"""
test_check.py
Script di validazione architetturale, sintattica e funzionale per T7 Workout Platform.
Verifica conformita al 100% React 18 + TypeScript Strict:
1. Integrita catalogo 328 esercizi tipizzati (296 base + 32 clinical-knee) in src/data/exercises/*.ts
2. Integrita 119 condizioni cliniche in src/data/conditions/*.ts
3. Integrita 322 fonti scientifiche peer-reviewed in src/data/sources.ts
4. Scanner a macchina a stati per bilanciamento delimitatori ({}, (), [], template ${}) in src/
5. Configurazione tsconfig.json (allowJs: false, strict: true)
6. Configurazione tsconfig.test.json (extends ./tsconfig.json, include src/**/* e tests/**/*.ts)
7. Integrita index.html (mount puro React #root, zero script tag legacy js/)
8. Configurazione Service Worker sw.js (cache versioning t7-workout-v...)
9. Controllo tipi applicativo: npm run typecheck (tsc --noEmit)
10. Controllo tipi test suite: npm run typecheck:tests (tsc -p tsconfig.test.json --noEmit)
11..N. Esecuzione dinamica di tutti i test in tests/*.test.ts tramite tsx locale (npx --no-install tsx)
"""

import glob
import json
import os
import re
import subprocess
import sys
from typing import Optional

# ============================================================================
# COSTANTI DI CONFIGURAZIONE E SOGLIE DI INTEGRITA DATI
# ============================================================================

REPO_ROOT = os.path.dirname(os.path.abspath(__file__))

TARGET_BASE_EXERCISES = 296
TARGET_CLINICAL_KNEE_EXERCISES = 32
TARGET_TOTAL_EXERCISES = 328
TARGET_CLINICAL_CONDITIONS = 119
TARGET_SCIENTIFIC_SOURCES = 322
STATIC_VALIDATION_STEPS = 10

BASE_EXERCISE_CATEGORY_FILES = (
    "chest.ts",
    "back.ts",
    "legs.ts",
    "shoulders.ts",
    "arms.ts",
    "core.ts",
)
CLINICAL_KNEE_FILE = "clinical-knee.ts"
EXERCISES_INDEX_FILE = "index.ts"

CONDITION_CATEGORY_FILES = (
    "arti-inferiori.ts",
    "arti-superiori.ts",
    "colonna.ts",
    "neurologiche-speciali.ts",
    "sistemiche.ts",
)

NPM_EXECUTABLE = "npm.cmd" if os.name == "nt" else "npm"
NPX_EXECUTABLE = "npx.cmd" if os.name == "nt" else "npx"

JS_REGEX_PRECEDING_KEYWORDS = frozenset({
    "return",
    "case",
    "throw",
    "typeof",
    "void",
    "delete",
    "yield",
    "await",
    "in",
    "of",
    "instanceof",
    "new",
    "do",
    "else",
})

JS_STRING_PRECEDING_KEYWORDS = frozenset({
    "return",
    "case",
    "throw",
    "typeof",
    "void",
    "delete",
    "yield",
    "await",
    "new",
    "from",
    "import",
    "export",
    "default",
    "as",
    "satisfies",
    "extends",
})

REGEX_PRECEDING_OPERATOR_CHARS = frozenset("=([,:;&|?{^~+-*%")

CLOSING_DELIMITER_MAP = {
    ")": ("(", "parentheses"),
    "]": ("[", "brackets"),
}

UNCLOSED_TOKEN_LABELS = {
    "{": "braces",
    "${": "template interpolation braces",
    "(": "parentheses",
    "[": "brackets",
    "`": "template literal",
}


# ============================================================================
# FUNZIONI HELPER E SCANNER SINTATTICO A MACCHINA A STATI
# ============================================================================

def fail(message: str) -> None:
    """
    Stampa un messaggio di errore formattato e termina immediatamente il processo con codice 1.
    Input: message (descrizione dell'errore rilevato).
    Output: non ritorna (termina con sys.exit(1)).
    """
    print(f"FAILED: {message}")
    sys.exit(1)


def build_subprocess_env() -> dict[str, str]:
    """
    Costruisce l'ambiente per i sottoprocessi npm/npx confinando la cache in .browser-env/npm-cache.
    Input: nessuno.
    Output: dizionario delle variabili d'ambiente aggiornato.
    """
    env = os.environ.copy()
    env.setdefault("NPM_CONFIG_CACHE", os.path.join(REPO_ROOT, ".browser-env", "npm-cache"))
    return env


def has_closing_regex_slash_on_line(content: str, start_idx: int) -> bool:
    """
    Verifica se uno slash '/' in posizione start_idx possiede uno slash di chiusura valido sulla stessa riga,
    rispettando gli escape '\\' e le classi di caratteri '[...]'.
    Input: content (sorgente completo), start_idx (indice dello slash iniziale).
    Output: True se esiste uno slash di chiusura valido prima di fine riga, False altrimenti.
    """
    length = len(content)
    cursor = start_idx + 1
    if cursor >= length or content[cursor] in ("\n", "\r", "*", "/"):
        return False

    in_char_class = False
    while cursor < length:
        ch = content[cursor]
        if ch in ("\n", "\r"):
            return False
        if ch == "\\":
            if cursor + 1 >= length or content[cursor + 1] in ("\n", "\r"):
                return False
            cursor += 2
            continue
        if ch == "[" and not in_char_class:
            in_char_class = True
        elif ch == "]" and in_char_class:
            in_char_class = False
        elif ch == "/" and not in_char_class:
            return True
        cursor += 1

    return False


def scan_delimiters(file_path: str, content: str) -> Optional[str]:
    """
    Analizza il codice TypeScript/TSX/JS tramite macchina a stati finiti ignorando commenti,
    stringhe, parti testuali dei template literal e regex literal, verificando il bilanciamento
    rigoroso su stack di '{}', '()', '[]' ed espressioni '${...}'.
    Input: file_path (percorso del file per diagnostica), content (testo sorgente).
    Output: None se il file e bilanciato, oppure stringa descrittiva dell'errore rilevato.
    """
    length = len(content)
    idx = 0
    line = 1
    state = "CODE"
    stack: list[tuple[str, int]] = []
    last_token = "START"
    last_word = ""
    in_regex_class = False
    is_jsx_file = file_path.endswith((".tsx", ".jsx"))

    while idx < length:
        ch = content[idx]

        if state == "LINE_COMMENT":
            if ch == "\n":
                line += 1
                state = "CODE"
            idx += 1
            continue

        if state == "BLOCK_COMMENT":
            if ch == "\n":
                line += 1
                idx += 1
                continue
            if ch == "*" and idx + 1 < length and content[idx + 1] == "/":
                state = "CODE"
                idx += 2
                continue
            idx += 1
            continue

        if state in ("SINGLE_QUOTE", "DOUBLE_QUOTE"):
            quote_char = "'" if state == "SINGLE_QUOTE" else '"'
            if ch == "\\":
                if idx + 1 < length and content[idx + 1] == "\n":
                    line += 1
                idx += 2
                continue
            if ch == quote_char:
                state = "CODE"
                last_token = "VALUE"
                last_word = ""
                idx += 1
                continue
            if ch == "\n":
                return f"Unclosed string literal in {file_path} at line {line}"
            idx += 1
            continue

        if state == "TEMPLATE":
            if ch == "\\":
                if idx + 1 < length and content[idx + 1] == "\n":
                    line += 1
                idx += 2
                continue
            if ch == "\n":
                line += 1
                idx += 1
                continue
            if ch == "$" and idx + 1 < length and content[idx + 1] == "{":
                stack.append(("${", line))
                state = "CODE"
                last_token = "REGEX_OP"
                last_word = ""
                idx += 2
                continue
            if ch == "`":
                if not stack or stack[-1][0] != "`":
                    return f"Mismatched template literal in {file_path} at line {line}"
                stack.pop()
                state = "CODE"
                last_token = "VALUE"
                last_word = ""
                idx += 1
                continue
            idx += 1
            continue

        if state == "REGEX":
            if ch == "\\":
                if idx + 1 >= length or content[idx + 1] in ("\n", "\r"):
                    return f"Unclosed regex literal in {file_path} at line {line}"
                idx += 2
                continue
            if ch in ("\n", "\r"):
                return f"Unclosed regex literal in {file_path} at line {line}"
            if ch == "[" and not in_regex_class:
                in_regex_class = True
            elif ch == "]" and in_regex_class:
                in_regex_class = False
            elif ch == "/" and not in_regex_class:
                idx += 1
                while idx < length and content[idx].isalpha():
                    idx += 1
                state = "CODE"
                last_token = "VALUE"
                last_word = ""
                continue
            idx += 1
            continue

        # Stato CODE normale (o interno a espressione ${...} di template literal)
        if ch == "\n":
            line += 1
            idx += 1
            continue

        if ch.isspace():
            idx += 1
            continue

        # Commenti single-line e multi-line (non alterano last_token)
        if ch == "/" and idx + 1 < length and content[idx + 1] == "/":
            state = "LINE_COMMENT"
            idx += 2
            continue
        if ch == "/" and idx + 1 < length and content[idx + 1] == "*":
            state = "BLOCK_COMMENT"
            idx += 2
            continue

        # Distinzione tra regex literal (/.../), divisione (a / b) e tag JSX (</div>, />)
        if ch == "/":
            can_start_regex = (
                last_token in ("START", "REGEX_OP")
                or (last_token == "WORD" and last_word in JS_REGEX_PRECEDING_KEYWORDS)
            )
            if can_start_regex and has_closing_regex_slash_on_line(content, idx):
                state = "REGEX"
                in_regex_class = False
                idx += 1
                continue
            last_token = "DIV_OP"
            last_word = ""
            idx += 1
            continue

        # Stringhe '...' e "..." (con gestione apostrofi testuali JSX es. l'upgrade in .tsx)
        if ch in ("'", '"'):
            prev_ch = content[idx - 1] if idx > 0 else ""
            is_jsx_apostrophe = (
                is_jsx_file
                and ch == "'"
                and (prev_ch.isalnum() or prev_ch in ("_", "$"))
                and last_word not in JS_STRING_PRECEDING_KEYWORDS
            )
            if is_jsx_apostrophe:
                idx += 1
                continue
            state = "SINGLE_QUOTE" if ch == "'" else "DOUBLE_QUOTE"
            idx += 1
            continue

        # Apertura template literal
        if ch == "`":
            stack.append(("`", line))
            state = "TEMPLATE"
            idx += 1
            continue

        # Identificatori, keyword e letterali numerici
        if ch.isalnum() or ch in ("_", "$"):
            word_start = idx
            while idx < length and (content[idx].isalnum() or content[idx] in ("_", "$")):
                idx += 1
            word = content[word_start:idx]
            if last_token == "DOT":
                # Accesso a proprieta (es. obj.return): non e una keyword
                last_token = "VALUE"
                last_word = ""
            elif word[0].isalpha() or word[0] in ("_", "$"):
                last_token = "WORD"
                last_word = word
            else:
                last_token = "VALUE"
                last_word = ""
            continue

        # Delimitatori di apertura
        if ch in ("{", "(", "["):
            stack.append((ch, line))
            last_token = "REGEX_OP"
            last_word = ""
            idx += 1
            continue

        # Chiusura '}' (blocco/oggetto '{' oppure fine interpolazione template '${')
        if ch == "}":
            if not stack:
                return f"Mismatched braces in {file_path} (unexpected '}}' at line {line})"
            top_tok, open_line = stack[-1]
            if top_tok == "{":
                stack.pop()
                last_token = "CLOSE_BRACE"
                last_word = ""
                idx += 1
                continue
            if top_tok == "${":
                stack.pop()
                state = "TEMPLATE"
                last_token = "VALUE"
                last_word = ""
                idx += 1
                continue
            return (
                f"Mismatched braces in {file_path} "
                f"(found '}}' at line {line}, expected closing for '{top_tok}' from line {open_line})"
            )

        # Chiusura ')' oppure ']'
        if ch in CLOSING_DELIMITER_MAP:
            expected_open, label = CLOSING_DELIMITER_MAP[ch]
            if not stack:
                return f"Mismatched {label} in {file_path} (unexpected '{ch}' at line {line})"
            top_tok, open_line = stack[-1]
            if top_tok != expected_open:
                return (
                    f"Mismatched {label} in {file_path} "
                    f"(found '{ch}' at line {line}, expected closing for '{top_tok}' from line {open_line})"
                )
            stack.pop()
            last_token = "CLOSE_DELIM"
            last_word = ""
            idx += 1
            continue

        # Operatore freccia '=>'
        if ch == "=" and idx + 1 < length and content[idx + 1] == ">":
            last_token = "REGEX_OP"
            last_word = ""
            idx += 2
            continue

        # Operatori '++' e '--'
        if ch in ("+", "-") and idx + 1 < length and content[idx + 1] == ch:
            if last_token not in ("VALUE", "WORD", "CLOSE_DELIM", "CLOSE_BRACE"):
                last_token = "REGEX_OP"
            last_word = ""
            idx += 2
            continue

        # Operatore '.' e optional chaining '?.'
        if ch == ".":
            last_token = "DOT"
            last_word = ""
            idx += 1
            continue
        if ch == "?" and idx + 1 < length and content[idx + 1] == ".":
            last_token = "DOT"
            last_word = ""
            idx += 2
            continue

        # Operatore '!': distingue '!=', '!==', '!' prefisso da TS non-null assertion postfissa 'x!'
        if ch == "!":
            if idx + 1 < length and content[idx + 1] == "=":
                last_token = "REGEX_OP"
                last_word = ""
                idx += 2
                if idx < length and content[idx] == "=":
                    idx += 1
                continue
            if (
                last_token in ("VALUE", "CLOSE_DELIM", "CLOSE_BRACE")
                or (last_token == "WORD" and last_word not in JS_REGEX_PRECEDING_KEYWORDS)
            ):
                last_token = "VALUE"
            else:
                last_token = "REGEX_OP"
            last_word = ""
            idx += 1
            continue

        # Altri operatori
        if ch in REGEX_PRECEDING_OPERATOR_CHARS:
            last_token = "REGEX_OP"
        else:
            last_token = "OTHER_OP"
        last_word = ""
        idx += 1

    if state == "BLOCK_COMMENT":
        return f"Unclosed block comment in {file_path}"
    if state in ("SINGLE_QUOTE", "DOUBLE_QUOTE"):
        return f"Unclosed string literal in {file_path}"
    if state == "TEMPLATE":
        return f"Unclosed template literal in {file_path}"
    if state == "REGEX":
        return f"Unclosed regex literal in {file_path}"
    if stack:
        top_tok, open_line = stack[-1]
        label = UNCLOSED_TOKEN_LABELS.get(top_tok, "delimiters")
        return f"Mismatched {label} in {file_path} (unclosed '{top_tok}' from line {open_line})"

    return None


def strip_non_code_and_check_delimiters(file_path: str, content: str) -> None:
    """
    Verifica il bilanciamento dei delimitatori sul contenuto di un file ignorando commenti,
    stringhe, template literal e regex; interrompe l'esecuzione invocando fail() in caso di errore.
    Input: file_path (percorso del file), content (contenuto testuale).
    Output: nessuno (termina con fail() se rileva sbilanciamenti).
    """
    error = scan_delimiters(file_path, content)
    if error is not None:
        fail(error)


def verify_delimiter_scanner_self_tests() -> None:
    """
    Esegue un auto-test in memoria dello scanner sintattico per garantire che delimitatori
    sbilanciati dentro stringhe, commenti, template e regex siano ignorati e il codice rotto fallisca.
    Input: nessuno.
    Output: nessuno (chiama fail() se un caso di auto-test fallisce).
    """
    valid_samples = (
        ("mem_strings.ts", 'const a = "unbalanced ( [ {"; const b = \'unbalanced ) ] }\\\'\';'),
        ("mem_comments.ts", "// unbalanced ( [ {\n/* unbalanced ) ] } */\nexport const ok = (1 + 2);"),
        ("mem_template.ts", "const t = `head ( [ { ${ { k: `inner ) ] } ${(1 + 2)}` } } tail ( [ {`;"),
        ("mem_regex_jsx.tsx", "const r = /[({]\\/\\)/gi; const view = <div>{10 / 2}</div>;"),
        ("mem_ts_nonnull.ts", "function calc(v: number | null): number { return v! / 2 + (8 / 4); }"),
    )
    for sample_name, sample_code in valid_samples:
        err = scan_delimiters(sample_name, sample_code)
        if err is not None:
            fail(f"Scanner self-test false positive on {sample_name}: {err}")

    invalid_samples = (
        ("mem_bad_open.ts", "{ ("),
        ("mem_bad_cross.ts", "function broken() { return [1, 2); }"),
        ("mem_bad_tpl_expr.ts", "const broken = `value: ${ (1 + 2 }`;"),
        ("mem_bad_extra_close.ts", "const x = 1; }"),
    )
    for sample_name, sample_code in invalid_samples:
        err = scan_delimiters(sample_name, sample_code)
        if err is None:
            fail(f"Scanner self-test missed broken syntax in {sample_name}")


def run_checked_command(cmd: list[str], env: dict[str, str], failure_message: str) -> None:
    """
    Esegue un comando esterno nella root del repository e verifica che termini con exit code 0.
    Input: cmd (lista argomenti comando), env (variabili ambiente), failure_message (messaggio errore).
    Output: nessuno (stampa stdout/stderr e chiama fail() se returncode != 0).
    """
    result = subprocess.run(
        cmd,
        cwd=REPO_ROOT,
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if result.returncode != 0:
        if result.stdout:
            print(result.stdout)
        if result.stderr:
            print(result.stderr)
        fail(failure_message)


# ============================================================================
# ESECUZIONE PIPELINE DI VALIDAZIONE CON NUMERAZIONE DINAMICA [step/total]
# ============================================================================

os.chdir(REPO_ROOT)

discovered_test_files = sorted(glob.glob(os.path.join("tests", "*.test.ts")))
if not discovered_test_files:
    fail("No test files (*.test.ts) discovered in tests/ directory")

total_steps = STATIC_VALIDATION_STEPS + len(discovered_test_files)
current_step = 0
subprocess_env = build_subprocess_env()


def print_step_header(description: str) -> None:
    """
    Incrementa il contatore globale degli step e stampa l'intestazione formattata [step/total].
    Input: description (titolo dello step di validazione).
    Output: nessuno.
    """
    global current_step
    current_step += 1
    print(f"\n[{current_step}/{total_steps}] {description}")


print("=== T7 WORKOUT PLATFORM VALIDATION SUITE ===")

# -------------------------------------------------------------
# 1. Validazione Catalogo Esercizi (296 Base + 32 Clinical = 328)
# -------------------------------------------------------------
print_step_header("Validating Exercise Catalog (src/data/exercises/)...")
base_exercises_count = 0
exercise_ids: set[str] = set()

for category_file in BASE_EXERCISE_CATEGORY_FILES:
    file_path = os.path.join("src", "data", "exercises", category_file)
    if not os.path.exists(file_path):
        fail(f"Missing category file: {file_path}")
    with open(file_path, "r", encoding="utf-8") as f:
        content = f.read()
    strip_non_code_and_check_delimiters(file_path, content)
    ids = re.findall(r'id:\s*[\'"]([^\'"]+)[\'"]', content)
    base_exercises_count += len(ids)
    for eid in ids:
        if eid in exercise_ids:
            fail(f"Duplicate exercise id '{eid}' found in {file_path}")
        exercise_ids.add(eid)

if base_exercises_count != TARGET_BASE_EXERCISES:
    fail(f"Expected {TARGET_BASE_EXERCISES} base exercises across 6 files, got {base_exercises_count}")

clinical_knee_path = os.path.join("src", "data", "exercises", CLINICAL_KNEE_FILE)
if not os.path.exists(clinical_knee_path):
    fail(f"Missing clinical exercise file: {clinical_knee_path}")
with open(clinical_knee_path, "r", encoding="utf-8") as f:
    clinical_knee_content = f.read()
strip_non_code_and_check_delimiters(clinical_knee_path, clinical_knee_content)

clinical_knee_ids = re.findall(r'id:\s*[\'"]([^\'"]+)[\'"]', clinical_knee_content)
for cid in clinical_knee_ids:
    if cid in exercise_ids:
        fail(f"Duplicate exercise id '{cid}' found in {clinical_knee_path}")
    exercise_ids.add(cid)

if len(clinical_knee_ids) != TARGET_CLINICAL_KNEE_EXERCISES:
    fail(
        f"Expected {TARGET_CLINICAL_KNEE_EXERCISES} clinical exercises in {clinical_knee_path}, "
        f"got {len(clinical_knee_ids)}"
    )

expected_clinical_ids = {f"cli_{idx:02d}" for idx in range(1, TARGET_CLINICAL_KNEE_EXERCISES + 1)}
missing_clinical_ids = sorted(expected_clinical_ids - set(clinical_knee_ids))
if missing_clinical_ids:
    fail(f"Missing expected clinical knee IDs in {clinical_knee_path}: {missing_clinical_ids}")

total_exercises = base_exercises_count + len(clinical_knee_ids)
if total_exercises != TARGET_TOTAL_EXERCISES:
    fail(f"Expected {TARGET_TOTAL_EXERCISES} total exercises, got {total_exercises}")

exercises_index_path = os.path.join("src", "data", "exercises", EXERCISES_INDEX_FILE)
if not os.path.exists(exercises_index_path):
    fail(f"Missing exercises barrel file: {exercises_index_path}")
with open(exercises_index_path, "r", encoding="utf-8") as f:
    strip_non_code_and_check_delimiters(exercises_index_path, f.read())

print(
    f"-> Found {base_exercises_count} base + {len(clinical_knee_ids)} clinical = "
    f"{total_exercises} exercises across 7 catalog files (Target: {TARGET_TOTAL_EXERCISES})."
)

# -------------------------------------------------------------
# 2. Validazione Condizioni Cliniche (119 Condizioni)
# -------------------------------------------------------------
print_step_header("Validating Clinical Conditions (src/data/conditions/)...")
total_conditions = 0
condition_ids: set[str] = set()

for cfn in CONDITION_CATEGORY_FILES:
    c_path = os.path.join("src", "data", "conditions", cfn)
    if not os.path.exists(c_path):
        fail(f"Missing clinical condition file: {c_path}")
    with open(c_path, "r", encoding="utf-8") as f:
        content = f.read()
    strip_non_code_and_check_delimiters(c_path, content)
    ids = re.findall(r'id:\s*[\'"]([^\'"]+)[\'"]', content)
    total_conditions += len(ids)
    for cid in ids:
        if cid in condition_ids:
            fail(f"Duplicate condition id '{cid}' found in {c_path}")
        condition_ids.add(cid)

cond_index = os.path.join("src", "data", "conditions", "index.ts")
if os.path.exists(cond_index):
    with open(cond_index, "r", encoding="utf-8") as f:
        strip_non_code_and_check_delimiters(cond_index, f.read())

print(f"-> Found {total_conditions} clinical conditions (Target: {TARGET_CLINICAL_CONDITIONS}).")
if total_conditions != TARGET_CLINICAL_CONDITIONS:
    fail(f"Expected {TARGET_CLINICAL_CONDITIONS} conditions, got {total_conditions}")

# -------------------------------------------------------------
# 3. Validazione Fonti Scientifiche (322 Fonti)
# -------------------------------------------------------------
print_step_header("Validating Scientific Sources (src/data/sources.ts)...")
sources_path = os.path.join("src", "data", "sources.ts")
if not os.path.exists(sources_path):
    fail(f"Missing sources file: {sources_path}")
with open(sources_path, "r", encoding="utf-8") as f:
    sources_content = f.read()
strip_non_code_and_check_delimiters(sources_path, sources_content)

source_ids = re.findall(r'[\'"]id[\'"]:\s*[\'"]([^\'"]+)[\'"]', sources_content)
if not source_ids:
    source_ids = re.findall(r'id:\s*[\'"]([^\'"]+)[\'"]', sources_content)

total_sources = len(source_ids)
print(f"-> Found {total_sources} scientific sources (Target: {TARGET_SCIENTIFIC_SOURCES}).")
if total_sources != TARGET_SCIENTIFIC_SOURCES:
    fail(f"Expected {TARGET_SCIENTIFIC_SOURCES} sources, got {total_sources}")

# -------------------------------------------------------------
# 4. Validazione Sintattica Ricorsiva TypeScript/TSX in src/
# -------------------------------------------------------------
print_step_header("Validating delimiter syntax across all src/ .ts and .tsx files...")
verify_delimiter_scanner_self_tests()

src_all = sorted(
    glob.glob(os.path.join("src", "**", "*.ts"), recursive=True)
    + glob.glob(os.path.join("src", "**", "*.tsx"), recursive=True)
)
if not src_all:
    fail("No TypeScript files found in src/")

for sf in src_all:
    with open(sf, "r", encoding="utf-8") as f:
        content = f.read()
    if len(content.strip()) == 0:
        fail(f"Empty source file detected: {sf}")
    strip_non_code_and_check_delimiters(sf, content)

print(f"-> Successfully checked {len(src_all)} TypeScript files in src/ with state-machine scanner.")

# -------------------------------------------------------------
# 5. Validazione tsconfig.json (allowJs: false, strict: true)
# -------------------------------------------------------------
print_step_header("Validating tsconfig.json...")
tsconfig_path = "tsconfig.json"
if not os.path.exists(tsconfig_path):
    fail("Missing tsconfig.json")
try:
    with open(tsconfig_path, "r", encoding="utf-8") as f:
        tsconfig = json.load(f)
except Exception as exc:
    fail(f"Malformed tsconfig.json: {exc}")

c_opts = tsconfig.get("compilerOptions", {})
if c_opts.get("allowJs") is not False:
    fail(f"tsconfig.json 'allowJs' must be false (current: {c_opts.get('allowJs')})")
if c_opts.get("strict") is not True:
    fail(f"tsconfig.json 'strict' must be true (current: {c_opts.get('strict')})")
print("-> tsconfig.json validated (allowJs: false, strict: true).")

# -------------------------------------------------------------
# 6. Validazione tsconfig.test.json (Test Suite Strict Typing Config)
# -------------------------------------------------------------
print_step_header("Validating tsconfig.test.json...")
tsconfig_test_path = "tsconfig.test.json"
if not os.path.exists(tsconfig_test_path):
    fail("Missing tsconfig.test.json")
try:
    with open(tsconfig_test_path, "r", encoding="utf-8") as f:
        tsconfig_test = json.load(f)
except Exception as exc:
    fail(f"Malformed tsconfig.test.json: {exc}")

if tsconfig_test.get("extends") != "./tsconfig.json":
    fail(f"tsconfig.test.json 'extends' must be './tsconfig.json' (current: {tsconfig_test.get('extends')})")

test_include = tsconfig_test.get("include", [])
if not isinstance(test_include, list) or "src/**/*" not in test_include or "tests/**/*.ts" not in test_include:
    fail(f"tsconfig.test.json 'include' must contain 'src/**/*' and 'tests/**/*.ts' (current: {test_include})")

print("-> tsconfig.test.json validated (extends ./tsconfig.json, includes src/**/* and tests/**/*.ts).")

# -------------------------------------------------------------
# 7. Validazione index.html (Mount Puro React, zero script legacy)
# -------------------------------------------------------------
print_step_header("Validating index.html...")
if not os.path.exists("index.html"):
    fail("Missing index.html")
with open("index.html", "r", encoding="utf-8") as f:
    html_content = f.read()

if 'id="root"' not in html_content:
    fail('index.html is missing root container: <div id="root"></div>')

if "/src/main.tsx" not in html_content:
    fail('index.html is missing React entry point: <script type="module" src="/src/main.tsx"></script>')

legacy_scripts = re.findall(r'<script[^>]*src=[\'"]js/[^\'"]+[\'"]', html_content)
if legacy_scripts:
    fail(f"index.html still references {len(legacy_scripts)} legacy scripts in js/: {legacy_scripts}")

print("-> index.html validated (clean React 18 mount, zero legacy scripts).")

# -------------------------------------------------------------
# 8. Validazione Service Worker (sw.js)
# -------------------------------------------------------------
print_step_header("Validating Service Worker (sw.js)...")
if not os.path.exists("sw.js"):
    fail("Missing sw.js")
with open("sw.js", "r", encoding="utf-8") as f:
    sw_content = f.read()

strip_non_code_and_check_delimiters("sw.js", sw_content)
if not re.search(r"t7-workout-v\d+", sw_content):
    fail("sw.js missing valid cache version pattern (t7-workout-v...)")

if re.search(r"['\"]\./js/", sw_content):
    fail("sw.js CORE_ASSETS still contains legacy ./js/ references")

print("-> sw.js validated (active cache versioning, clean asset manifest).")

# -------------------------------------------------------------
# 9. Controllo Tipi Applicazione (npm run typecheck)
# -------------------------------------------------------------
print_step_header("Running application strict typecheck (npm run typecheck)...")
run_checked_command(
    [NPM_EXECUTABLE, "run", "typecheck"],
    subprocess_env,
    "Application TypeScript typecheck (npm run typecheck) failed!",
)
print("-> Application TypeScript check passed (tsc --noEmit exit code 0).")

# -------------------------------------------------------------
# 10. Controllo Tipi Test Suite (npm run typecheck:tests)
# -------------------------------------------------------------
print_step_header("Running test suite strict typecheck (npm run typecheck:tests)...")
run_checked_command(
    [NPM_EXECUTABLE, "run", "typecheck:tests"],
    subprocess_env,
    "Test suite TypeScript typecheck (npm run typecheck:tests) failed!",
)
print("-> Test suite TypeScript check passed (tsc -p tsconfig.test.json --noEmit exit code 0).")

# -------------------------------------------------------------
# 11..N. Esecuzione Dinamica Suite di Test (tests/*.test.ts)
# -------------------------------------------------------------
for test_file in discovered_test_files:
    normalized_display_path = test_file.replace("\\", "/")
    print_step_header(f"Running unit test suite ({normalized_display_path})...")
    with open(test_file, "r", encoding="utf-8") as tf:
        test_source = tf.read()
    if len(test_source.strip()) == 0:
        fail(f"Empty test file detected: {normalized_display_path}")
    strip_non_code_and_check_delimiters(normalized_display_path, test_source)
    run_checked_command(
        [NPX_EXECUTABLE, "--no-install", "tsx", test_file],
        subprocess_env,
        f"Unit test suite failed: {normalized_display_path}",
    )
    print(f"-> {normalized_display_path} passed (100% tests OK).")

print("\n" + "=" * 50)
print("SUCCESS: 100% REACT 18 + TYPESCRIPT STRICT VALIDATION PASSED!")
print("=" * 50)
sys.exit(0)
