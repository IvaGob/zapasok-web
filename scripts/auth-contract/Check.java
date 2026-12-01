import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;

class Check {
    private static final Pattern EDGE_SPACES =
        Pattern.compile("\\A\\p{IsWhite_Space}+|\\p{IsWhite_Space}+\\z");
    private static final String ATOM = "[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+";
    private static final String LABEL = "[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?";
    private static final Pattern ADDRESS =
        Pattern.compile(ATOM + "(?:\\." + ATOM + ")*@" + LABEL + "(?:\\." + LABEL + ")+");
    private static final Pattern ALL_SPACES = Pattern.compile("\\p{IsWhite_Space}+");

    private record PasswordResult(String outcome, String value) {}

    private static String fromHex(String hex) {
        var result = new StringBuilder();
        for (int index = 0; index < hex.length(); index += 4) {
            result.append((char) Integer.parseInt(hex.substring(index, index + 4), 16));
        }
        return result.toString();
    }

    private static String username(String input, Map<Integer, String> folds) {
        var key = new StringBuilder();
        EDGE_SPACES.matcher(input).replaceAll("").codePoints().forEach(point -> {
            String folded = folds.get(point);
            if (folded == null) key.appendCodePoint(point);
            else key.append(folded);
        });
        return key.isEmpty() ? null : key.toString();
    }

    private static String recoveryEmail(String input) {
        String email = EDGE_SPACES.matcher(input).replaceAll("");
        return email.length() <= 254 && ADDRESS.matcher(email).matches()
            ? email.toLowerCase(Locale.ROOT) : null;
    }

    private static boolean invalidUnicode(String input) {
        return input.codePoints().anyMatch(point ->
            point >= Character.MIN_SURROGATE && point <= Character.MAX_SURROGATE);
    }

    private static PasswordResult reset(String input, String confirmation) {
        String outcome;
        int length = input.codePointCount(0, input.length());
        if (invalidUnicode(input) || invalidUnicode(confirmation)) outcome = "invalid_unicode";
        else if (length < 8) outcome = "too_short";
        else if (length > 128) outcome = "too_long";
        else if (input.codePoints().allMatch(Character::isDigit)) outcome = "all_decimal_digits";
        else if (ALL_SPACES.matcher(input).matches()) outcome = "all_whitespace";
        else if (!input.equals(confirmation)) outcome = "confirmation_mismatch";
        else return new PasswordResult("accept", input);
        return new PasswordResult(outcome, null);
    }

    private static PasswordResult expectedPassword(String outcome, String input) {
        return new PasswordResult(outcome,
            outcome.equals("accept") || outcome.equals("accept_unchanged") ? input : null);
    }

    private static Process prepare(String... args) throws IOException {
        var command = new java.util.ArrayList<>(java.util.List.of("python3", "scripts/auth-contract/prepare.py"));
        command.addAll(java.util.List.of(args));
        return new ProcessBuilder(command).redirectError(ProcessBuilder.Redirect.INHERIT).start();
    }

    public static void main(String[] args) throws IOException, InterruptedException {
        var folds = new HashMap<Integer, String>();
        Process foldSource = prepare("folds");
        String unicodeVersion;
        try (var reader = foldSource.inputReader(StandardCharsets.UTF_8)) {
            unicodeVersion = reader.readLine();
            for (String line; (line = reader.readLine()) != null;) {
                String[] row = line.split("\t", -1);
                folds.put(Integer.parseInt(row[0], 16), fromHex(row[1]));
            }
        }
        if (foldSource.waitFor() != 0 || folds.isEmpty()) throw new IOException("Case-fold table unavailable");

        Process vectors = prepare("vectors", args[0]);
        int count = 0;
        try (var reader = vectors.inputReader(StandardCharsets.UTF_8)) {
            for (String line; (line = reader.readLine()) != null;) {
                String[] row = line.split("\t", -1);
                String input = fromHex(row[1]);
                String expected = row[3].equals("-") ? null : fromHex(row[3]);
                Object actual = switch (row[0]) {
                    case "username" -> username(input, folds);
                    case "recovery_email" -> recoveryEmail(input);
                    case "legacy_password" -> input.isEmpty()
                        ? new PasswordResult("required", null)
                        : new PasswordResult("accept_unchanged", input);
                    case "reset_password" -> reset(input, fromHex(row[2]));
                    default -> throw new IllegalArgumentException("Unknown corpus section " + row[0]);
                };
                Object expectation = switch (row[0]) {
                    case "legacy_password", "reset_password" -> expectedPassword(expected, input);
                    default -> expected;
                };
                count++;
                if (!Objects.equals(expectation, actual)) {
                    throw new AssertionError(row[0] + " case " + count + " failed");
                }
            }
        }
        if (vectors.waitFor() != 0 || count == 0) throw new IOException("Corpus unavailable");
        System.out.printf("PASS: %d cases (Java %s, reference folds Unicode %s)%n",
            count, Runtime.version(), unicodeVersion);
    }
}
