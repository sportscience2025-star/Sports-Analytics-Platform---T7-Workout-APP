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
9. Conformita testi e linguaggio UI (Regola 11) su src/**/*.tsx
10. Controllo tipi applicativo: npm run typecheck (tsc --noEmit)
11. Controllo tipi test suite: npm run typecheck:tests (tsc -p tsconfig.test.json --noEmit)
12..N. Esecuzione dinamica di tutti i test in tests/*.test.ts tramite tsx locale (npx --no-install tsx)
"""

import glob
import json
import os
import re
import subprocess
import sys
from typing import Optional
from urllib.parse import unquote

# ============================================================================
# COSTANTI DI CONFIGURAZIONE E SOGLIE DI INTEGRITA DATI
# ============================================================================

REPO_ROOT = os.path.dirname(os.path.abspath(__file__))

TARGET_BASE_EXERCISES = 296
TARGET_CLINICAL_KNEE_EXERCISES = 32
TARGET_TOTAL_EXERCISES = 328
TARGET_CLINICAL_CONDITIONS = 119
TARGET_SCIENTIFIC_SOURCES = 322
STATIC_VALIDATION_STEPS = 11

STRICT_RULE_11_ALL_FILES = True
STRICT_RULE_11_PREFIXES = ("src/features/readiness/",)
RULE_11_DIAGNOSTIC_SAMPLE_LIMIT = 20
RULE_11_SNIPPET_MAX_LEN = 100

RULE_11_UI_ATTRIBUTES = frozenset({
    "title",
    "placeholder",
    "aria-label",
    "label",
    "shortLabel",
    "description",
    "actionLabel",
    "message",
    "subtitle",
    "emptyMessage",
    "helperText",
    "operationalSummary",
    "restrictedClinicalDetail",
})

JSX_PRECEDING_KEYWORDS = frozenset({
    "return",
    "yield",
    "await",
    "throw",
    "case",
    "default",
    "else",
    "do",
    "in",
    "of",
    "typeof",
    "void",
    "delete",
    "new",
    "export",
})

RULE_11_PROHIBITED_PATTERNS: tuple[tuple[str, str, re.Pattern[str]], ...] = (
    (
        "internal_architecture",
        "Termini architetturali interni",
        re.compile(
            r"(?i:\b(?:silo[123]_[a-z0-9_]*|Silo\s*[123]|Partizion[ei]|TASK-\d+|ADR-\d+|FLOW-[A-Z0-9-]+|tier[123]|"
            r"Bunker|KMS|Vault|Engine\s*[1-6]|Tier\s+[123]|pgvector|RLS-Before(?:-LLM)?|"
            r"ASR\s*Whisper|Cloud\s+Run|RBAC|FIDO2|WORM|Regola\s*\d+)\b|VECTOR\(\d+\))",
        ),
    ),
    (
        "ai_jargon_names",
        "Nomi vietati 'da AI'",
        re.compile(
            r"\b(?:Workout\s+Cockpit|Cockpit|Control\s+Room|Command\s+Center)\b",
            re.IGNORECASE,
        ),
    ),
    (
        "placeholders",
        "Segnaposto provvisori",
        re.compile(
            r"(?i:\b(?:in\s+arrivo|Atleta\s+Esempio|Lorem\s+ipsum)\b)|\b(?:TODO|FIXME|TBD)\b",
        ),
    ),
    (
        "unaccented_italian",
        "Parole italiane senza accento",
        re.compile(
            r"\b(?:Velocita|Modalita|Qualita|Attivita|Funzionalita|Intensita|Disponibilita|Conformita|"
            r"Responsabilita|Identita|Priorita|Operativita|Integrita|Perche|Piu|"
            r"Stabilita|Mobilita|Affidabilita|Validita|Confidenzialita|Capacita|Elasticita|Rigidita|"
            r"Flessibilita|Quantita|Realta|Societa|Unita|Verita|Espanol|Francais|"
            r"non\s+e|e\s+vincolat[ao]|e\s+disponibil[ei]|e\s+riservat[ao]|e\s+espost[ao])\b",
            re.IGNORECASE,
        ),
    ),
    (
        "dropped_apostrophe",
        "Apostrofo mancante in italiano",
        re.compile(
            r"\b(?:[lLdD]\s+(?:enclave|upload|interrogazione|esito|atleta|analisi|accoppiamento|errore|esercizio|allenamento)|"
            r"dell\s+(?:LLM|atleta|app|analisi|utente))\b",
            re.IGNORECASE,
        ),
    ),
    (
        "raw_technical_ids",
        "ID tecnici grezzi o UUID esposti",
        re.compile(
            r"\b(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|ath_\d+|ex_\d+|sess_[a-z0-9_]+)\b",
            re.IGNORECASE,
        ),
    ),
)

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


def _read_quoted_literal(content: str, start_idx: int, start_line: int) -> tuple[str, int, int]:
    """
    Legge una stringa letterale delimitata da apici singoli o doppi a partire da start_idx.
    Input: content (testo sorgente), start_idx (indice dell'apice di apertura), start_line (riga corrente).
    Output: tupla (valore decodificato, indice successivo alla chiusura, riga aggiornata).
    """
    quote_char = content[start_idx]
    length = len(content)
    cursor = start_idx + 1
    cur_line = start_line
    chars: list[str] = []

    while cursor < length:
        ch = content[cursor]
        if ch == "\\":
            if cursor + 1 < length:
                nxt = content[cursor + 1]
                if nxt == "\n":
                    cur_line += 1
                chars.append(nxt)
                cursor += 2
                continue
            break
        if ch == "\n":
            cur_line += 1
        if ch == quote_char:
            return "".join(chars), cursor + 1, cur_line
        chars.append(ch)
        cursor += 1

    return "".join(chars), cursor, cur_line


def _read_static_template_literal(
    content: str,
    start_idx: int,
    start_line: int,
) -> tuple[Optional[str], int, int]:
    """
    Legge un template literal statico (privo di interpolazioni '${...}') a partire da start_idx.
    Input: content (testo sorgente), start_idx (indice del backtick iniziale), start_line (riga corrente).
    Output: tupla (testo oppure None se dinamico, indice successivo, riga aggiornata).
    """
    length = len(content)
    cursor = start_idx + 1
    cur_line = start_line
    chars: list[str] = []

    while cursor < length:
        ch = content[cursor]
        if ch == "\\":
            if cursor + 1 < length:
                nxt = content[cursor + 1]
                if nxt == "\n":
                    cur_line += 1
                chars.append(nxt)
                cursor += 2
                continue
            break
        if ch == "\n":
            cur_line += 1
        if ch == "$" and cursor + 1 < length and content[cursor + 1] == "{":
            return None, start_idx + 1, start_line
        if ch == "`":
            return "".join(chars), cursor + 1, cur_line
        chars.append(ch)
        cursor += 1

    return None, start_idx + 1, start_line


def _find_matching_brace_end(content: str, open_brace_idx: int, start_line: int) -> tuple[int, int]:
    """
    Individua l'indice della parentesi graffa '}' corrispondente a quella aperta in open_brace_idx,
    ignorando commenti, stringhe, template literal (${...}) e regex literal.
    Input: content (testo sorgente), open_brace_idx (indice '{'), start_line (riga di apertura).
    Output: tupla (indice della '}' di chiusura o len(content), riga corrispondente).
    """
    length = len(content)
    cursor = open_brace_idx + 1
    cur_line = start_line
    state = "CODE"
    stack: list[str] = ["{"]
    last_token = "START"
    last_word = ""
    in_regex_class = False

    while cursor < length:
        ch = content[cursor]

        if state == "LINE_COMMENT":
            if ch == "\n":
                cur_line += 1
                state = "CODE"
            cursor += 1
            continue

        if state == "BLOCK_COMMENT":
            if ch == "\n":
                cur_line += 1
                cursor += 1
                continue
            if ch == "*" and cursor + 1 < length and content[cursor + 1] == "/":
                state = "CODE"
                cursor += 2
                continue
            cursor += 1
            continue

        if state in ("SINGLE_QUOTE", "DOUBLE_QUOTE"):
            quote_char = "'" if state == "SINGLE_QUOTE" else '"'
            if ch == "\\":
                if cursor + 1 < length and content[cursor + 1] == "\n":
                    cur_line += 1
                cursor += 2
                continue
            if ch == "\n":
                cur_line += 1
            if ch == quote_char:
                state = "CODE"
                last_token = "VALUE"
                last_word = ""
            cursor += 1
            continue

        if state == "TEMPLATE":
            if ch == "\\":
                if cursor + 1 < length and content[cursor + 1] == "\n":
                    cur_line += 1
                cursor += 2
                continue
            if ch == "\n":
                cur_line += 1
                cursor += 1
                continue
            if ch == "$" and cursor + 1 < length and content[cursor + 1] == "{":
                stack.append("${")
                state = "CODE"
                last_token = "REGEX_OP"
                last_word = ""
                cursor += 2
                continue
            if ch == "`":
                if stack and stack[-1] == "`":
                    stack.pop()
                state = "CODE"
                last_token = "VALUE"
                last_word = ""
                cursor += 1
                continue
            cursor += 1
            continue

        if state == "REGEX":
            if ch == "\\":
                cursor += 2
                continue
            if ch in ("\n", "\r"):
                state = "CODE"
                continue
            if ch == "[" and not in_regex_class:
                in_regex_class = True
            elif ch == "]" and in_regex_class:
                in_regex_class = False
            elif ch == "/" and not in_regex_class:
                cursor += 1
                while cursor < length and content[cursor].isalpha():
                    cursor += 1
                state = "CODE"
                last_token = "VALUE"
                last_word = ""
                continue
            cursor += 1
            continue

        if ch == "\n":
            cur_line += 1
            cursor += 1
            continue
        if ch.isspace():
            cursor += 1
            continue
        if ch == "/" and cursor + 1 < length and content[cursor + 1] == "/":
            state = "LINE_COMMENT"
            cursor += 2
            continue
        if ch == "/" and cursor + 1 < length and content[cursor + 1] == "*":
            state = "BLOCK_COMMENT"
            cursor += 2
            continue
        if ch == "/":
            can_regex = (
                last_token in ("START", "REGEX_OP")
                or (last_token == "WORD" and last_word in JS_REGEX_PRECEDING_KEYWORDS)
            )
            if can_regex and has_closing_regex_slash_on_line(content, cursor):
                state = "REGEX"
                in_regex_class = False
                cursor += 1
                continue
            last_token = "DIV_OP"
            last_word = ""
            cursor += 1
            continue
        if ch in ("'", '"'):
            state = "SINGLE_QUOTE" if ch == "'" else "DOUBLE_QUOTE"
            cursor += 1
            continue
        if ch == "`":
            stack.append("`")
            state = "TEMPLATE"
            cursor += 1
            continue
        if ch == "{":
            stack.append("{")
            last_token = "REGEX_OP"
            last_word = ""
            cursor += 1
            continue
        if ch == "}":
            if stack:
                top_tok = stack.pop()
                if not stack:
                    return cursor, cur_line
                if top_tok == "${":
                    state = "TEMPLATE"
                    last_token = "VALUE"
                    last_word = ""
                    cursor += 1
                    continue
            last_token = "CLOSE_BRACE"
            last_word = ""
            cursor += 1
            continue
        if ch.isalnum() or ch in ("_", "$"):
            w_start = cursor
            while cursor < length and (content[cursor].isalnum() or content[cursor] in ("_", "$")):
                cursor += 1
            word = content[w_start:cursor]
            if last_token == "DOT":
                last_token = "VALUE"
                last_word = ""
            elif word[0].isalpha() or word[0] in ("_", "$"):
                last_token = "WORD"
                last_word = word
            else:
                last_token = "VALUE"
                last_word = ""
            continue
        if ch == ".":
            last_token = "DOT"
            last_word = ""
            cursor += 1
            continue
        if ch in REGEX_PRECEDING_OPERATOR_CHARS or ch == "!":
            last_token = "REGEX_OP"
        elif ch in (")", "]"):
            last_token = "CLOSE_DELIM"
        else:
            last_token = "OTHER_OP"
        last_word = ""
        cursor += 1

    return length, cur_line


def _looks_like_jsx_open_tag(content: str, lt_idx: int) -> bool:
    """
    Verifica euristicamente se '<' in posizione lt_idx apre un tag/fragment JSX anziche un generic TS.
    Input: content (testo sorgente), lt_idx (indice del carattere '<').
    Output: True se sintatticamente compatibile con un tag JSX di apertura, False altrimenti.
    """
    length = len(content)
    if lt_idx + 1 >= length:
        return False
    nxt = content[lt_idx + 1]
    if nxt == ">":
        return True
    if not (nxt.isalpha() or nxt in ("_", "$")):
        return False

    cursor = lt_idx + 1
    while cursor < length and (content[cursor].isalnum() or content[cursor] in ("_", "$", ".")):
        cursor += 1

    ws_cur = cursor
    while ws_cur < length and content[ws_cur].isspace():
        ws_cur += 1
    if ws_cur >= length:
        return False

    # Esclude parametri generici TS come <T,>, <T = Default> o <T extends Base>
    if content[ws_cur] in (",", "="):
        return False
    if content.startswith("extends", ws_cur) and (
        ws_cur + 7 >= length or not (content[ws_cur + 7].isalnum() or content[ws_cur + 7] == "_")
    ):
        return False
    return True


SVG_TEXT_TAG_RE = re.compile(r"<text\b[^>]*>([^<]+)</text>", re.IGNORECASE)
SVG_DATA_URL_PREFIX_RE = re.compile(r"data:image/svg\+xml[^,]*,(.*)$", re.IGNORECASE | re.DOTALL)


def extract_svg_poster_texts(content: str) -> list[tuple[int, str, str]]:
    """
    Estrae i testi visibili dentro tag SVG `<text>...</text>` presenti in letterali stringa
    o template literal statici (inclusi data URL `data:image/svg+xml` URL-encoded), ignorando commenti.
    Input: content (sorgente .tsx completo).
    Output: lista di tuple (riga, tipo_origine, testo).
    """
    results: list[tuple[int, str, str]] = []
    length = len(content)
    idx = 0
    line = 1
    last_token = "START"
    last_word = ""

    def inspect_literal(val: str, lit_line: int) -> None:
        lower_val = val.lower()
        if "data:image/svg+xml" in lower_val:
            data_match = SVG_DATA_URL_PREFIX_RE.search(val)
            if data_match is not None:
                decoded = unquote(data_match.group(1))
                for t_match in SVG_TEXT_TAG_RE.finditer(decoded):
                    inner = t_match.group(1).strip()
                    if inner:
                        results.append((lit_line, "svg_poster_text", inner))
            return
        if "<text" in lower_val and "</text>" in lower_val:
            for t_match in SVG_TEXT_TAG_RE.finditer(val):
                inner = t_match.group(1).strip()
                if inner:
                    exact_line = lit_line + val[:t_match.start()].count("\n")
                    results.append((exact_line, "svg_poster_text", inner))

    while idx < length:
        ch = content[idx]
        if ch == "\n":
            line += 1
            idx += 1
            continue
        if ch.isspace():
            idx += 1
            continue
        if ch == "/" and idx + 1 < length and content[idx + 1] == "/":
            while idx < length and content[idx] != "\n":
                idx += 1
            continue
        if ch == "/" and idx + 1 < length and content[idx + 1] == "*":
            idx += 2
            while idx < length and not (
                content[idx] == "*" and idx + 1 < length and content[idx + 1] == "/"
            ):
                if content[idx] == "\n":
                    line += 1
                idx += 1
            idx = min(idx + 2, length)
            continue
        if ch == "/":
            can_regex = (
                last_token in ("START", "REGEX_OP")
                or (last_token == "WORD" and last_word in JS_REGEX_PRECEDING_KEYWORDS)
            )
            if can_regex and has_closing_regex_slash_on_line(content, idx):
                idx += 1
                in_cc = False
                while idx < length:
                    c2 = content[idx]
                    if c2 in ("\n", "\r"):
                        break
                    if c2 == "\\":
                        idx += 2
                        continue
                    if c2 == "[" and not in_cc:
                        in_cc = True
                    elif c2 == "]" and in_cc:
                        in_cc = False
                    elif c2 == "/" and not in_cc:
                        idx += 1
                        while idx < length and content[idx].isalpha():
                            idx += 1
                        break
                    idx += 1
                last_token = "VALUE"
                last_word = ""
                continue
            last_token = "DIV_OP"
            last_word = ""
            idx += 1
            continue
        if ch in ("'", '"'):
            val, next_idx, next_line = _read_quoted_literal(content, idx, line)
            inspect_literal(val, line)
            idx, line = next_idx, next_line
            last_token = "VALUE"
            last_word = ""
            continue
        if ch == "`":
            val, next_idx, next_line = _read_static_template_literal(content, idx, line)
            if val is not None:
                inspect_literal(val, line)
                idx, line = next_idx, next_line
                last_token = "VALUE"
                last_word = ""
                continue
            idx += 1
            last_token = "REGEX_OP"
            last_word = ""
            continue
        if ch.isalpha() or ch in ("_", "$"):
            w_start = idx
            while idx < length and (content[idx].isalnum() or content[idx] in ("_", "$")):
                idx += 1
            word = content[w_start:idx]
            if last_token == "DOT":
                last_token = "VALUE"
                last_word = ""
            else:
                last_token = "WORD"
                last_word = word
            continue
        if ch == ".":
            last_token = "DOT"
            last_word = ""
            idx += 1
            continue
        if ch in REGEX_PRECEDING_OPERATOR_CHARS or ch == "!":
            last_token = "REGEX_OP"
        else:
            last_token = "OTHER_OP"
        last_word = ""
        idx += 1

    return results


def extract_tsx_ui_texts(
    content: str,
    start_mode: str = "CODE",
) -> list[tuple[int, str, str]]:
    """
    Estrae da un file .tsx esclusivamente testi visibili all'utente:
    1) nodi testo JSX (>testo<) fuori da commenti (//, /*...*/, {/*...*/}) e blocchi <style>;
    2) stringhe letterali statiche in attributi/proprieta UI (RULE_11_UI_ATTRIBUTES);
    3) rami testuali statici di operatori ternari JSX ({cond ? '...' : '...'}).
    Input: content (contenuto testuale del file .tsx), start_mode ('CODE' oppure 'JSX_EXPR').
    Output: lista di tuple (numero_riga_iniziale, tipo_origine, testo).
    """
    results: list[tuple[int, str, str]] = []
    length = len(content)
    idx = 0
    line = 1
    mode_stack: list[dict[str, object]] = [
        {
            "type": start_mode,
            "braces": 0,
            "ternary_depth": 0,
            "last_token": "START",
            "last_word": "",
        }
    ]

    def try_extract_object_prop(prop_name: str, colon_search_idx: int, cur_line: int) -> Optional[tuple[int, int]]:
        if prop_name not in RULE_11_UI_ATTRIBUTES:
            return None
        ws = colon_search_idx
        ws_line = cur_line
        while ws < length and content[ws].isspace():
            if content[ws] == "\n":
                ws_line += 1
            ws += 1
        if ws >= length or content[ws] != ":":
            return None

        ws2 = ws + 1
        ws2_line = ws_line
        while ws2 < length and content[ws2].isspace():
            if content[ws2] == "\n":
                ws2_line += 1
            ws2 += 1
        if ws2 >= length:
            return None

        if content[ws2] in ("'", '"'):
            val, after_s, after_l = _read_quoted_literal(content, ws2, ws2_line)
            if val.strip():
                results.append((ws2_line, f"prop:{prop_name}", val))
            return after_s, after_l
        if content[ws2] == "`":
            val, after_t, after_l = _read_static_template_literal(content, ws2, ws2_line)
            if val is not None and val.strip():
                results.append((ws2_line, f"prop:{prop_name}", val))
                return after_t, after_l
        return None

    def parse_jsx_open_tag(lt_idx: int, lt_line: int) -> bool:
        nonlocal idx, line
        cursor = lt_idx + 1
        cur_line = lt_line

        if cursor < length and content[cursor] == ">":
            idx = cursor + 1
            line = cur_line
            mode_stack.append({"type": "JSX_TEXT", "tag": ""})
            return True

        tag_start = cursor
        while cursor < length and (content[cursor].isalnum() or content[cursor] in ("_", "$", ".")):
            cursor += 1
        tag_name = content[tag_start:cursor]

        while cursor < length:
            ch = content[cursor]
            if ch == "\n":
                cur_line += 1
                cursor += 1
                continue
            if ch.isspace():
                cursor += 1
                continue
            if ch == "/" and cursor + 1 < length and content[cursor + 1] == "/":
                while cursor < length and content[cursor] != "\n":
                    cursor += 1
                continue
            if ch == "/" and cursor + 1 < length and content[cursor + 1] == "*":
                cursor += 2
                while cursor < length and not (
                    content[cursor] == "*" and cursor + 1 < length and content[cursor + 1] == "/"
                ):
                    if content[cursor] == "\n":
                        cur_line += 1
                    cursor += 1
                cursor = min(cursor + 2, length)
                continue
            if ch == "/" and cursor + 1 < length and content[cursor + 1] == ">":
                idx = cursor + 2
                line = cur_line
                return True
            if ch == ">":
                idx = cursor + 1
                line = cur_line
                if tag_name.lower() == "style":
                    end_style = re.search(r"</style\s*>", content[idx:], re.IGNORECASE)
                    if end_style is not None:
                        skipped = content[idx:idx + end_style.end()]
                        line += skipped.count("\n")
                        idx += end_style.end()
                    return True
                mode_stack.append({"type": "JSX_TEXT", "tag": tag_name})
                return True

            if ch.isalpha() or ch in ("_", "$"):
                attr_start = cursor
                while cursor < length and (content[cursor].isalnum() or content[cursor] in ("_", "-", "$")):
                    cursor += 1
                attr_name = content[attr_start:cursor]
                while cursor < length and content[cursor].isspace():
                    if content[cursor] == "\n":
                        cur_line += 1
                    cursor += 1

                if cursor < length and content[cursor] == "=":
                    cursor += 1
                    while cursor < length and content[cursor].isspace():
                        if content[cursor] == "\n":
                            cur_line += 1
                        cursor += 1

                    if cursor < length and content[cursor] in ("'", '"'):
                        val_line = cur_line
                        val, cursor, cur_line = _read_quoted_literal(content, cursor, cur_line)
                        if attr_name in RULE_11_UI_ATTRIBUTES and val.strip():
                            results.append((val_line, f"attr:{attr_name}", val))
                        continue

                    if cursor < length and content[cursor] == "{":
                        inner = cursor + 1
                        inner_line = cur_line
                        while inner < length and content[inner].isspace():
                            if content[inner] == "\n":
                                inner_line += 1
                            inner += 1

                        extracted_static = False
                        if inner < length and content[inner] in ("'", '"'):
                            val_line = inner_line
                            val, after_str, after_line = _read_quoted_literal(content, inner, inner_line)
                            ws, ws_line = after_str, after_line
                            while ws < length and content[ws].isspace():
                                if content[ws] == "\n":
                                    ws_line += 1
                                ws += 1
                            if ws < length and content[ws] == "}":
                                if attr_name in RULE_11_UI_ATTRIBUTES and val.strip():
                                    results.append((val_line, f"attr:{attr_name}", val))
                                cursor = ws + 1
                                cur_line = ws_line
                                extracted_static = True
                        elif inner < length and content[inner] == "`":
                            val_line = inner_line
                            val, after_tpl, after_line = _read_static_template_literal(content, inner, inner_line)
                            if val is not None:
                                ws, ws_line = after_tpl, after_line
                                while ws < length and content[ws].isspace():
                                    if content[ws] == "\n":
                                        ws_line += 1
                                    ws += 1
                                if ws < length and content[ws] == "}":
                                    if attr_name in RULE_11_UI_ATTRIBUTES and val.strip():
                                        results.append((val_line, f"attr:{attr_name}", val))
                                    cursor = ws + 1
                                    cur_line = ws_line
                                    extracted_static = True

                        if not extracted_static:
                            sub_start = cursor + 1
                            sub_start_line = cur_line
                            end_brace, end_line = _find_matching_brace_end(content, cursor, cur_line)
                            sub_mode = "JSX_EXPR" if attr_name in RULE_11_UI_ATTRIBUTES else "CODE"
                            for r_line, r_kind, r_txt in extract_tsx_ui_texts(
                                content[sub_start:end_brace],
                                start_mode=sub_mode,
                            ):
                                results.append((sub_start_line + r_line - 1, r_kind, r_txt))
                            cursor = min(end_brace + 1, length)
                            cur_line = end_line
                        continue
                continue

            if ch == "{":
                sub_start = cursor + 1
                sub_start_line = cur_line
                end_brace, end_line = _find_matching_brace_end(content, cursor, cur_line)
                for r_line, r_kind, r_txt in extract_tsx_ui_texts(content[sub_start:end_brace]):
                    results.append((sub_start_line + r_line - 1, r_kind, r_txt))
                cursor = min(end_brace + 1, length)
                cur_line = end_line
                continue

            return False

        return False

    while idx < length:
        top = mode_stack[-1]
        if top["type"] == "JSX_TEXT":
            text_start = idx
            text_line = line
            while idx < length and content[idx] not in ("<", "{"):
                if content[idx] == "\n":
                    line += 1
                idx += 1
            chunk = content[text_start:idx]
            if chunk.strip():
                results.append((text_line, "jsx_text", chunk))
            if idx >= length:
                break

            ch = content[idx]
            if ch == "{":
                if content.startswith("{/*", idx):
                    end_comment = content.find("*/}", idx + 3)
                    if end_comment == -1:
                        line += content[idx:].count("\n")
                        idx = length
                    else:
                        line += content[idx:end_comment + 3].count("\n")
                        idx = end_comment + 3
                    continue
                mode_stack.append(
                    {
                        "type": "JSX_EXPR",
                        "braces": 0,
                        "ternary_depth": 0,
                        "last_token": "START",
                        "last_word": "",
                    }
                )
                idx += 1
                continue

            if ch == "<":
                if idx + 1 < length and content[idx + 1] == "/":
                    end_gt = content.find(">", idx + 2)
                    if end_gt == -1:
                        break
                    line += content[idx:end_gt + 1].count("\n")
                    idx = end_gt + 1
                    mode_stack.pop()
                    continue
                if not parse_jsx_open_tag(idx, line):
                    idx += 1
                continue

        else:
            ch = content[idx]
            if ch == "\n":
                line += 1
                idx += 1
                continue
            if ch.isspace():
                idx += 1
                continue
            if ch == "/" and idx + 1 < length and content[idx + 1] == "/":
                while idx < length and content[idx] != "\n":
                    idx += 1
                continue
            if ch == "/" and idx + 1 < length and content[idx + 1] == "*":
                idx += 2
                while idx < length and not (
                    content[idx] == "*" and idx + 1 < length and content[idx + 1] == "/"
                ):
                    if content[idx] == "\n":
                        line += 1
                    idx += 1
                idx = min(idx + 2, length)
                continue
            if ch == "/":
                can_regex = (
                    top["last_token"] in ("START", "REGEX_OP")
                    or (top["last_token"] == "WORD" and top["last_word"] in JS_REGEX_PRECEDING_KEYWORDS)
                )
                if can_regex and has_closing_regex_slash_on_line(content, idx):
                    idx += 1
                    in_cc = False
                    while idx < length:
                        c2 = content[idx]
                        if c2 in ("\n", "\r"):
                            break
                        if c2 == "\\":
                            idx += 2
                            continue
                        if c2 == "[" and not in_cc:
                            in_cc = True
                        elif c2 == "]" and in_cc:
                            in_cc = False
                        elif c2 == "/" and not in_cc:
                            idx += 1
                            while idx < length and content[idx].isalpha():
                                idx += 1
                            break
                        idx += 1
                    top["last_token"] = "VALUE"
                    top["last_word"] = ""
                    continue
                top["last_token"] = "DIV_OP"
                top["last_word"] = ""
                idx += 1
                continue

            if ch in ("'", '"'):
                s_line = line
                s_val, after_s, after_l = _read_quoted_literal(content, idx, line)
                if top["last_token"] != "DOT":
                    prop_match = try_extract_object_prop(s_val, after_s, after_l)
                    if prop_match is not None:
                        idx, line = prop_match
                        top["last_token"] = "VALUE"
                        top["last_word"] = ""
                        continue
                if (
                    top["type"] == "JSX_EXPR"
                    and int(top["braces"]) == 0
                    and top["last_token"] == "TERNARY_OP"
                    and s_val.strip()
                ):
                    results.append((s_line, "jsx_ternary", s_val))
                idx, line = after_s, after_l
                top["last_token"] = "VALUE"
                top["last_word"] = ""
                continue

            if ch == "`":
                if (
                    top["type"] == "JSX_EXPR"
                    and int(top["braces"]) == 0
                    and top["last_token"] == "TERNARY_OP"
                ):
                    t_line = line
                    t_val, after_t, after_l = _read_static_template_literal(content, idx, line)
                    if t_val is not None:
                        if t_val.strip():
                            results.append((t_line, "jsx_ternary", t_val))
                        idx, line = after_t, after_l
                        top["last_token"] = "VALUE"
                        top["last_word"] = ""
                        continue
                idx += 1
                while idx < length:
                    c2 = content[idx]
                    if c2 == "\\":
                        if idx + 1 < length and content[idx + 1] == "\n":
                            line += 1
                        idx += 2
                        continue
                    if c2 == "\n":
                        line += 1
                        idx += 1
                        continue
                    if c2 == "$" and idx + 1 < length and content[idx + 1] == "{":
                        mode_stack.append(
                            {
                                "type": "TEMPLATE_EXPR",
                                "braces": 0,
                                "ternary_depth": 0,
                                "last_token": "START",
                                "last_word": "",
                            }
                        )
                        idx += 2
                        break
                    if c2 == "`":
                        idx += 1
                        top["last_token"] = "VALUE"
                        top["last_word"] = ""
                        break
                    idx += 1
                continue

            if ch == "<":
                can_jsx = (
                    top["last_token"] in ("START", "REGEX_OP")
                    or (top["last_token"] == "WORD" and top["last_word"] in JSX_PRECEDING_KEYWORDS)
                )
                if can_jsx and _looks_like_jsx_open_tag(content, idx):
                    if parse_jsx_open_tag(idx, line):
                        top["last_token"] = "VALUE"
                        top["last_word"] = ""
                        continue
                top["last_token"] = "OTHER_OP"
                top["last_word"] = ""
                idx += 1
                continue

            if ch.isalpha() or ch in ("_", "$"):
                w_start = idx
                while idx < length and (content[idx].isalnum() or content[idx] in ("_", "$")):
                    idx += 1
                word = content[w_start:idx]
                if top["last_token"] != "DOT":
                    prop_match = try_extract_object_prop(word, idx, line)
                    if prop_match is not None:
                        idx, line = prop_match
                        top["last_token"] = "VALUE"
                        top["last_word"] = ""
                        continue
                if top["last_token"] == "DOT":
                    top["last_token"] = "VALUE"
                    top["last_word"] = ""
                else:
                    top["last_token"] = "WORD"
                    top["last_word"] = word
                continue

            if ch.isdigit():
                while idx < length and (content[idx].isalnum() or content[idx] in (".", "_")):
                    idx += 1
                top["last_token"] = "VALUE"
                top["last_word"] = ""
                continue

            if ch == "{":
                top["braces"] = int(top["braces"]) + 1
                top["last_token"] = "REGEX_OP"
                top["last_word"] = ""
                idx += 1
                continue

            if ch == "}":
                if int(top["braces"]) > 0:
                    top["braces"] = int(top["braces"]) - 1
                    top["last_token"] = "CLOSE_BRACE"
                    top["last_word"] = ""
                    idx += 1
                    continue
                if len(mode_stack) > 1:
                    popped = mode_stack.pop()
                    if popped["type"] == "TEMPLATE_EXPR":
                        idx += 1
                        while idx < length:
                            c2 = content[idx]
                            if c2 == "\\":
                                if idx + 1 < length and content[idx + 1] == "\n":
                                    line += 1
                                idx += 2
                                continue
                            if c2 == "\n":
                                line += 1
                                idx += 1
                                continue
                            if c2 == "$" and idx + 1 < length and content[idx + 1] == "{":
                                mode_stack.append(
                                    {"type": "TEMPLATE_EXPR", "braces": 0, "last_token": "START", "last_word": ""}
                                )
                                idx += 2
                                break
                            if c2 == "`":
                                idx += 1
                                mode_stack[-1]["last_token"] = "VALUE"
                                mode_stack[-1]["last_word"] = ""
                                break
                            idx += 1
                        continue
                    idx += 1
                    continue
                idx += 1
                continue

            if ch in ("(", "["):
                top["last_token"] = "REGEX_OP"
                top["last_word"] = ""
                idx += 1
                continue
            if ch in (")", "]"):
                top["last_token"] = "CLOSE_DELIM"
                top["last_word"] = ""
                idx += 1
                continue
            if ch == "=" and idx + 1 < length and content[idx + 1] == ">":
                top["last_token"] = "REGEX_OP"
                top["last_word"] = ""
                idx += 2
                continue
            if ch == ".":
                top["last_token"] = "DOT"
                top["last_word"] = ""
                idx += 1
                continue
            if ch == "?":
                if idx + 1 < length and content[idx + 1] == ".":
                    top["last_token"] = "DOT"
                    top["last_word"] = ""
                    idx += 2
                    continue
                if idx + 1 < length and content[idx + 1] == "?":
                    top["last_token"] = "REGEX_OP"
                    top["last_word"] = ""
                    idx += 2
                    continue
                if top["type"] == "JSX_EXPR" and int(top["braces"]) == 0:
                    top["ternary_depth"] = int(top["ternary_depth"]) + 1
                    top["last_token"] = "TERNARY_OP"
                else:
                    top["last_token"] = "REGEX_OP"
                top["last_word"] = ""
                idx += 1
                continue
            if ch == ":":
                if (
                    top["type"] == "JSX_EXPR"
                    and int(top["braces"]) == 0
                    and int(top["ternary_depth"]) > 0
                ):
                    top["ternary_depth"] = int(top["ternary_depth"]) - 1
                    top["last_token"] = "TERNARY_OP"
                else:
                    top["last_token"] = "REGEX_OP"
                top["last_word"] = ""
                idx += 1
                continue
            if ch in REGEX_PRECEDING_OPERATOR_CHARS or ch == "!":
                top["last_token"] = "REGEX_OP"
            else:
                top["last_token"] = "OTHER_OP"
            top["last_word"] = ""
            idx += 1

    return results


def _format_rule_11_snippet(raw_text: str, match_start: int) -> str:
    """
    Formatta una riga pulita e troncata attorno al match rilevato per i report diagnostici.
    Input: raw_text (testo estratto), match_start (offset del match).
    Output: snippet normalizzato su una sola riga.
    """
    line_start = raw_text.rfind("\n", 0, match_start) + 1
    line_end = raw_text.find("\n", match_start)
    if line_end == -1:
        line_end = len(raw_text)
    normalized = " ".join(raw_text[line_start:line_end].split())
    if len(normalized) > RULE_11_SNIPPET_MAX_LEN:
        return normalized[:RULE_11_SNIPPET_MAX_LEN - 3] + "..."
    return normalized


def validate_ui_copy_rule_11() -> None:
    """
    Step statico Regola 11: scansiona tutti i file .tsx in src/ estraendo esclusivamente
    nodi testo JSX e attributi/proprieta UI statiche, verificando i divieti di copy e linguaggio.
    Modalita Opzione A: bloccante su STRICT_RULE_11_PREFIXES (o su tutto se STRICT_RULE_11_ALL_FILES=True),
    diagnostico senza blocco sui restanti file .tsx.
    Input: nessuno.
    Output: nessuno (invoca fail() in caso di violazioni in perimetro strict).
    """
    print_step_header("Validating UI Copy & Language (Rule 11 across src/**/*.tsx)...")

    tsx_files = sorted(glob.glob(os.path.join("src", "**", "*.tsx"), recursive=True))
    if not tsx_files:
        fail("No .tsx files found in src/ for Rule 11 UI copy validation")

    strict_violations: list[tuple[str, str, int, str, str]] = []
    diagnostic_violations: list[tuple[str, str, int, str, str]] = []
    diag_counts: dict[str, int] = {cat: 0 for cat, _, _ in RULE_11_PROHIBITED_PATTERNS}
    strict_counts: dict[str, int] = {cat: 0 for cat, _, _ in RULE_11_PROHIBITED_PATTERNS}
    diag_files: set[str] = set()
    strict_files_checked = 0

    for sf in tsx_files:
        rel_path = os.path.relpath(sf, REPO_ROOT).replace("\\", "/")
        is_strict_file = STRICT_RULE_11_ALL_FILES or any(
            rel_path.startswith(prefix) for prefix in STRICT_RULE_11_PREFIXES
        )
        if is_strict_file:
            strict_files_checked += 1

        with open(sf, "r", encoding="utf-8") as fh:
            content = fh.read()

        extracted_texts = extract_tsx_ui_texts(content) + extract_svg_poster_texts(content)
        for base_line, _origin, ui_text in extracted_texts:
            for category, _cat_label, pattern in RULE_11_PROHIBITED_PATTERNS:
                for match in pattern.finditer(ui_text):
                    exact_line = base_line + ui_text[:match.start()].count("\n")
                    snippet = _format_rule_11_snippet(ui_text, match.start())
                    entry = (category, rel_path, exact_line, match.group(0), snippet)
                    if is_strict_file:
                        strict_violations.append(entry)
                        strict_counts[category] += 1
                    else:
                        diagnostic_violations.append(entry)
                        diag_counts[category] += 1
                        diag_files.add(rel_path)

    print(
        f"[Rule 11 Diagnostic] Scanned {len(tsx_files)} .tsx files "
        f"(strict_scope_files={strict_files_checked}, STRICT_RULE_11_ALL_FILES={STRICT_RULE_11_ALL_FILES})."
    )
    if diagnostic_violations:
        counts_summary = ", ".join(f"{cat}={diag_counts[cat]}" for cat, _, _ in RULE_11_PROHIBITED_PATTERNS)
        print(
            f"[Rule 11 Diagnostic] Found {len(diagnostic_violations)} diagnostic findings "
            f"across {len(diag_files)} non-strict files -> {counts_summary}"
        )
        for cat, fpath, ln, token, snippet in diagnostic_violations[:RULE_11_DIAGNOSTIC_SAMPLE_LIMIT]:
            print(f"[Rule 11 Diagnostic] {fpath}:{ln} -> [{cat}: '{token}'] {snippet}")
        remaining = len(diagnostic_violations) - RULE_11_DIAGNOSTIC_SAMPLE_LIMIT
        if remaining > 0:
            print(f"[Rule 11 Diagnostic] ... and {remaining} more diagnostic finding(s).")
    else:
        print("[Rule 11 Diagnostic] 0 findings in non-strict .tsx files.")

    if strict_violations:
        strict_summary = ", ".join(f"{cat}={strict_counts[cat]}" for cat, _, _ in RULE_11_PROHIBITED_PATTERNS)
        print(f"-> Strict Rule 11 check FAILED ({len(strict_violations)} violation(s): {strict_summary}):")
        for cat, fpath, ln, token, snippet in strict_violations:
            print(f"   {fpath}:{ln} -> [{cat}: '{token}'] {snippet}")
        fail(
            f"Rule 11 UI copy violation(s) detected in strict scope "
            f"(STRICT_RULE_11_PREFIXES={STRICT_RULE_11_PREFIXES}, count={len(strict_violations)})"
        )

    print(
        f"-> Rule 11 strict validation passed "
        f"(0 violations across {strict_files_checked} strict file(s), prefixes={STRICT_RULE_11_PREFIXES})."
    )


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
# 9. Validazione Testi e Linguaggio Interfaccia (Regola 11)
# -------------------------------------------------------------
validate_ui_copy_rule_11()

# -------------------------------------------------------------
# 10. Controllo Tipi Applicazione (npm run typecheck)
# -------------------------------------------------------------
print_step_header("Running application strict typecheck (npm run typecheck)...")
run_checked_command(
    [NPM_EXECUTABLE, "run", "typecheck"],
    subprocess_env,
    "Application TypeScript typecheck (npm run typecheck) failed!",
)
print("-> Application TypeScript check passed (tsc --noEmit exit code 0).")

# -------------------------------------------------------------
# 11. Controllo Tipi Test Suite (npm run typecheck:tests)
# -------------------------------------------------------------
print_step_header("Running test suite strict typecheck (npm run typecheck:tests)...")
run_checked_command(
    [NPM_EXECUTABLE, "run", "typecheck:tests"],
    subprocess_env,
    "Test suite TypeScript typecheck (npm run typecheck:tests) failed!",
)
print("-> Test suite TypeScript check passed (tsc -p tsconfig.test.json --noEmit exit code 0).")

# -------------------------------------------------------------
# 12..N. Esecuzione Dinamica Suite di Test (tests/*.test.ts)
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
