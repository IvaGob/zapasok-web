import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Base64;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;

class Check {
    private static final String ATOM = "[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+";
    private static final String LABEL = "(?![xX][nN]--)[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?";
    private static final String DOMAIN = LABEL + "(?:\\." + LABEL + ")+";
    private static final Pattern ADDRESS = Pattern.compile(ATOM + "(?:\\." + ATOM + ")*@" + DOMAIN);
    private static final Pattern HINT = Pattern.compile("(?:[a-z0-9])?•••@" + DOMAIN);
    private static final Pattern TOKEN = Pattern.compile("[A-Za-z0-9_-]{43}");

    private record UnicodeData(Map<Integer, String> folds, Set<Integer> whitespace, Set<Integer> digits) {}

    private static UnicodeData loadUnicodeData() throws IOException {
        var data = new UnicodeData(new HashMap<>(), new HashSet<>(), new HashSet<>());
        var lines = Files.readAllLines(Path.of("scripts/auth-contract/unicode-15.1.0.tsv"))
            .stream().filter(line -> !line.isBlank() && !line.startsWith("#")).toList();
        if (!lines.getFirst().equals("15.1.0")) throw new IOException("Expected Unicode 15.1.0");
        for (String line : lines.subList(1, lines.size())) {
            String[] row = line.split("\t");
            if (row[0].equals("F")) {
                var folded = new StringBuilder();
                for (String point : row[2].split(" ")) folded.appendCodePoint(Integer.parseInt(point, 16));
                data.folds().put(Integer.parseInt(row[1], 16), folded.toString());
            } else {
                Set<Integer> category = switch (row[0]) {
                    case "W" -> data.whitespace();
                    case "N" -> data.digits();
                    default -> throw new IOException("Unknown Unicode table row");
                };
                String[] range = row[1].split("-");
                int first = Integer.parseInt(range[0], 16);
                int last = Integer.parseInt(range[range.length - 1], 16);
                for (int point = first; point <= last; point++) category.add(point);
            }
        }
        if (data.folds().isEmpty() || data.whitespace().isEmpty() || data.digits().isEmpty()) {
            throw new IOException("Incomplete Unicode data");
        }
        return data;
    }

    private record PasswordResult(String outcome, String value) {}

    private static String fromHex(String hex) {
        var result = new StringBuilder();
        for (int index = 0; index < hex.length(); index += 4) {
            result.append((char) Integer.parseInt(hex.substring(index, index + 4), 16));
        }
        return result.toString();
    }

    private static String trim(String value, UnicodeData data) {
        int start = 0;
        int end = value.length();
        // All Unicode 15.1 White_Space code points are in the BMP.
        while (start < end && data.whitespace().contains((int) value.charAt(start))) start++;
        while (end > start && data.whitespace().contains((int) value.charAt(end - 1))) end--;
        return value.substring(start, end);
    }

    private static String username(String input, UnicodeData data) {
        String username = trim(input, data);
        if (username.isEmpty() || username.contains("@")) return null;
        var key = new StringBuilder();
        username.codePoints().forEach(point -> {
            String folded = data.folds().get(point);
            if (folded == null) key.appendCodePoint(point);
            else key.append(folded);
        });
        return key.toString();
    }

    private static String recoveryEmail(String input, UnicodeData data) {
        String email = trim(input, data);
        return email.length() <= 254 && email.indexOf('@') <= 64 && ADDRESS.matcher(email).matches()
            ? email.toLowerCase(Locale.ROOT) : null;
    }

    private static String recoveryMask(String input, UnicodeData data) {
        String email = recoveryEmail(input, data);
        if (email == null) return null;
        int separator = email.indexOf('@');
        char first = email.charAt(0);
        boolean reveal = separator >= 2 && (first >= 'a' && first <= 'z' || first >= '0' && first <= '9');
        return (reveal ? String.valueOf(first) : "") + "•••" + email.substring(separator);
    }

    private static String recoveryToken(String input) {
        if (!TOKEN.matcher(input).matches()) return null;
        byte[] bytes = Base64.getUrlDecoder().decode(input);
        return bytes.length == 32 && Base64.getUrlEncoder().withoutPadding().encodeToString(bytes).equals(input)
            ? input : null;
    }

    private static boolean invalidUnicode(String input) {
        return input.codePoints().anyMatch(point ->
            point >= Character.MIN_SURROGATE && point <= Character.MAX_SURROGATE);
    }

    private static PasswordResult reset(String input, String confirmation, UnicodeData data) {
        String outcome;
        int length = input.codePointCount(0, input.length());
        if (invalidUnicode(input) || invalidUnicode(confirmation)) outcome = "invalid_unicode";
        else if (length < 8) outcome = "too_short";
        else if (length > 128) outcome = "too_long";
        else if (input.codePoints().allMatch(data.digits()::contains)) outcome = "all_decimal_digits";
        else if (input.codePoints().allMatch(data.whitespace()::contains)) outcome = "all_whitespace";
        else if (input.indexOf('\r') >= 0 || input.indexOf('\n') >= 0) outcome = "invalid_format";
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
        UnicodeData data = loadUnicodeData();

        Process vectors = prepare("vectors", args[0]);
        int count = 0;
        try (var reader = vectors.inputReader(StandardCharsets.UTF_8)) {
            for (String line; (line = reader.readLine()) != null;) {
                String[] row = line.split("\t", -1);
                String input = fromHex(row[1]);
                String expected = row[3].equals("-") ? null : fromHex(row[3]);
                Object actual = switch (row[0]) {
                    case "username" -> username(input, data);
                    case "recovery_email" -> recoveryEmail(input, data);
                    case "recovery_mask" -> recoveryMask(input, data);
                    case "account_hint" -> HINT.matcher(input).matches() && input.length() - input.indexOf('@') - 1 <= 252
                        && input.equals(input.toLowerCase(Locale.ROOT))
                        ? input : null;
                    case "recovery_token" -> recoveryToken(input);
                    case "legacy_password" -> input.isEmpty()
                        ? new PasswordResult("required", null)
                        : new PasswordResult("accept_unchanged", input);
                    case "reset_password" -> reset(input, fromHex(row[2]), data);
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
        System.out.printf("PASS: %d cases (Java %s, pinned Unicode 15.1.0)%n",
            count, Runtime.version());
    }
}
