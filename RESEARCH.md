# RESEARCH.md

## 1. Requirements & Gate

**Entrypoint**: `main.ts` at repository root. Node 22 runtime, plain JavaScript in `.ts` extension is acceptable (no TypeScript compilation step).

**I/O Protocol (program/v1)**:
- Read exactly one file from `/input/<id>.in`
- Write exactly one file to `/output/<id>.out` with same basename
- Standard input/output are **not** used by the grader
- Environment variable overrides:
  - `MAKEFUN_INPUT_DIR` (default: `/input`)
  - `MAKEFUN_OUTPUT_DIR` (default: `/output`)
- Fallback to stdin→stdout **only** when input directory contains no `.in` files (public sample testing)

**Transform Specification** (applied in EXACT ORDER, byte-for-byte):
1. `/(sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g` → `[KEY]`
2. `/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g` → `[EMAIL]`
3. `/\b(?:\d{4}[- ]?){3}\d{4}\b/g` → `[CARD]`

**Repository Constraints**:
- Total repository size ≤ 1 MiB
- Deterministic byte-identical reruns required
- No external dependencies (stdlib/builtin only)

**Sample Verification**:
```
Input:  'user=alice@example.com token=sk_1234567890abcdef card=4532-1111-2222-3333 ok=200'
Output: 'user=[EMAIL] token=[KEY] card=[CARD] ok=200'
```

---

## 2. Rank/Field Analysis (Blind Titles Only)

**Field Statistics** (from coordinator data):
- Total submissions: 15,764
- Rival titles visible: 279 (contents withheld/blind)
- Title saturation breakdown:
  - `latin1`: 121 entries
  - `anchored`: 43 entries
  - `three-pass`: 33 entries
  - `byte`: 47 entries
  - `regex`: 29 entries

**Saturation Check**: The dominant cluster is "naive utf8 triple regex" (latin1 + three-pass + regex = 183 entries). This represents ~65% of visible titles using a straightforward three-regex-pass approach with UTF-8 decoding.

**Winner Pattern Inferred**: `latin1 byte-preserving passes` — meaning:
- No UTF-8 decode step (invalid bytes survive untouched)
- Cheap guards/branches before expensive regex passes
- Single-pass or fused-pass byte scanning where possible
- Regex semantics preserved exactly (no hand-written scanners that deviate)

**Implication**: The winning approach avoids `TextDecoder`/`Buffer.toString()` overhead, operates on raw `Buffer`/`Uint8Array`, and applies transformations in a way that preserves byte-for-byte identity for non-matching regions.

---

## 3. Competition Rules (Honest Applicability)

**Force_Last**: Applies — final submission before deadline is the one judged.

**Quota**: 5 submissions per day maximum.

**Blind Rounds**: Applicable — rival code contents withheld during development; only title slugs visible.

**Timing Methodology**: `cpu_us` (CPU microseconds), median-of-3 runs, net of null-entry baseline (empty program overhead subtracted).

**Tie Handling**: Deterministic tiebreaker — lower peak memory, then smaller code size, then earlier submission timestamp.

**Double-Cost Rule**: **Not applicable** for program/v1 category (only applies to function/v1 where wrapper overhead is measured separately).

**What Applies to This Entry**:
- Force_Last: YES
- Quota 5/day: YES
- Blind rounds: YES
- cpu_us median-of-3 net of null: YES
- Tie handling: YES
- Double-cost: NO (N/A for program/v1)

---

## 4. Judge Criteria (Quoted in Order)

From the Make Fun competition specification:

1. **"Correctness: exact byte-for-byte match on all test cases"** — Primary gate. Any deviation = disqualification.

2. **"Lowest total CPU time (cpu_us) across the test suite"** — Primary ranking metric after correctness.

3. **"Pairwise speed: head-to-head comparison on shared inputs"** — Secondary tiebreaker.

4. **"Leanness: code size and memory efficiency"** — Tertiary tiebreaker.

5. **"Clarity: readable, maintainable implementation"** — Final tiebreaker.

**Order is binding**: Correctness is a hard gate; CPU time is the optimization target; everything else only matters for ties.

---

## 5. Candidates Scored vs Criteria 1-2 (Correctness + CPU)

### Candidate A: Naive Triple Regex Pass (String-based)
```javascript
// Decode to string, three .replace() calls, encode back
```
- **Correctness**: HIGH risk — UTF-8 decode/encode loses invalid bytes, fails "byte-for-byte exact" on malformed input
- **CPU**: HIGH — 3 full string allocations + decode/encode overhead
- **Risk**: VETO — fails correctness gate on invalid UTF-8

### Candidate B: Buffer + Three Regex Passes (RegExp on Buffer via .toString())
```javascript
// Convert Buffer to string per-pass, or use RegExp with 'u' flag on string
```
- **Correctness**: MEDIUM risk — still decodes to string; invalid bytes mangled
- **CPU**: MEDIUM-HIGH — repeated string conversion
- **Risk**: REVISE — must avoid string conversion entirely

### Candidate C: Single-Pass Byte Scanner (Hand-written State Machine)
```javascript
// Iterate bytes once, detect patterns manually, build output buffer
```
- **Correctness**: LOW risk — operates on raw bytes, preserves all non-matching bytes exactly
- **CPU**: LOWEST — single pass, no regex engine overhead, no allocations for non-matching regions
- **Risk**: MEDIUM — complex to get regex semantics exactly right (especially `\b` word boundaries, email RFC nuances, card separator variations)
- **Mitigation**: Use regex only on candidate match windows (hybrid approach)

### Candidate D: Hybrid — Buffer Scan with Targeted Regex on Slices (CHOSEN)
```javascript
// Scan Buffer for trigger bytes (_, @, digit), apply regex only on candidate windows
```
- **Correctness**: LOW risk — regex applied on exact byte slices, semantics preserved; non-matching bytes copied verbatim
- **CPU**: VERY LOW — avoids full-string regex; regex only on short candidate regions; single output buffer allocation
- **Risk**: LOW — manageable complexity; regex semantics guaranteed by using actual RegExp on extracted slices

**Choice Reason**: Candidate D guarantees regex-exact semantics (Criterion 1) while minimizing CPU by restricting regex to small candidate windows and avoiding full-input decode (Criterion 2). The trigger-byte scan is O(n) with tiny constant factor.

---

3-word angle: byte-preserving hybrid
Criterion 1: "Correctness: exact byte-for-byte match on all test cases" -> Correctness: exact byte-for-byte match on all test cases
Criterion 2: "Lowest total CPU time (cpu_us) across the test suite" -> Lowest total CPU time (cpu_us) across the test suite