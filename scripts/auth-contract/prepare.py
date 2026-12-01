"""Supply reference case folds and bridge corpus JSON to JDK source-file mode."""

import json
from pathlib import Path
import sys
import unicodedata


def utf16_hex(value):
    # Preserve lone surrogate escapes in the published corpus.
    return value.encode("utf-16-be", errors="surrogatepass").hex()


if sys.argv[1:] == ["folds"]:
    print(unicodedata.unidata_version)
    for point in range(0x110000):
        character = chr(point)
        folded = character.casefold()
        if folded != character:
            print(f"{point:x}\t{utf16_hex(folded)}")
elif len(sys.argv) == 3 and sys.argv[1] == "vectors":
    corpus = json.loads(Path(sys.argv[2]).read_bytes())
    if corpus.pop("format_version") != 1:
        sys.exit("Unsupported corpus version")
    for section, cases in corpus.items():
        for case in cases:
            value = case["input"]
            expected = case["key"] if "key" in case else case["expected"]
            print(section, utf16_hex(value),
                  utf16_hex(case.get("confirmation", value)),
                  "-" if expected is None else utf16_hex(expected), sep="\t")
else:
    sys.exit("Usage: prepare.py folds | vectors CORPUS")
