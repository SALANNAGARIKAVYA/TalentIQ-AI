import type { z } from 'zod';
import {
  type CodingProblemSecret,
  CodingProblemSecretSchema,
} from '../../src/schemas/codingSchema.ts';

const RAW_CURATED_CODING_PROBLEM_SECRETS: Record<
  string,
  z.input<typeof CodingProblemSecretSchema>
> = {
  'fund-grade-threshold-summary': {
    problemId: 'fund-grade-threshold-summary',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'Single passing score boundary',
        input: '1\n50',
        expectedOutput: '50 1 Pass',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'All zeros boundary',
        input: '3\n0 0 0',
        expectedOutput: '0 0 Needs Improvement',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-3',
        label: '79 average Pass without Distinction',
        input: '2\n79 80',
        expectedOutput: '79 2 Pass',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `import sys\n\ndef solve():\n    data = list(map(int, sys.stdin.read().split()))\n    if not data:\n        return\n    n = data[0]\n    scores = data[1:1+n]\n    avg = sum(scores) // n\n    passed = sum(1 for x in scores if x >= 50)\n    label = 'Distinction' if avg >= 80 else ('Pass' if avg >= 50 else 'Needs Improvement')\n    print(f'{avg} {passed} {label}')\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nconst tokens = fs.readFileSync(0, 'utf8').trim().split(/\\s+/);\nif (tokens[0]) {\n  const n = Number(tokens[0]);\n  const scores = tokens.slice(1, 1 + n).map(Number);\n  const total = scores.reduce((a, b) => a + b, 0);\n  const avg = Math.floor(total / n);\n  const passed = scores.filter((x) => x >= 50).length;\n  const label = avg >= 80 ? 'Distinction' : avg >= 50 ? 'Pass' : 'Needs Improvement';\n  console.log(\`\${avg} \${passed} \${label}\`);\n}\n`,
      cpp: `#include <iostream>\nusing namespace std;\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    int n; if (!(cin >> n)) return 0;\n    long long sum = 0; int passed = 0;\n    for (int i = 0; i < n; ++i) { int x; cin >> x; sum += x; if (x >= 50) ++passed; }\n    long long avg = sum / n;\n    const char* label = avg >= 80 ? "Distinction" : (avg >= 50 ? "Pass" : "Needs Improvement");\n    cout << avg << ' ' << passed << ' ' << label << '\\n';\n    return 0;\n}\n`,
    },
    solutionExplanation:
      'Iterate once over the n scores, accumulating total sum and counting items >= 50. Integer floor division total // n gives the average, followed by clean conditional thresholds (>= 80, >= 50, else Needs Improvement).',
    referenceTimeComplexity: 'O(n)',
    referenceSpaceComplexity: 'O(1)',
  },

  'fund-hollow-diamond-pattern': {
    problemId: 'fund-hollow-diamond-pattern',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'n = 2 two rows',
        input: '2',
        expectedOutput: ' 1\n1 2',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'n = 5 pyramid',
        input: '5',
        expectedOutput: '    1\n   1 2\n  1   3\n 1     4\n1 2 3 4 5',
        isBoundary: false,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-3',
        label: 'n = 10 two-digit numbers alignment',
        input: '10',
        expectedOutput:
          '         1\n        1 2\n       1   3\n      1     4\n     1       5\n    1         6\n   1           7\n  1             8\n 1               9\n1 2 3 4 5 6 7 8 9 10',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `import sys\n\ndef solve():\n    raw = sys.stdin.read().strip()\n    if not raw:\n        return\n    n = int(raw)\n    lines = []\n    for i in range(1, n + 1):\n        prefix = ' ' * (n - i)\n        tokens = []\n        for j in range(1, i + 1):\n            if i == n or j == 1 or j == i:\n                tokens.append(str(j))\n            else:\n                tokens.append(' ' * len(str(j)))\n        lines.append(prefix + ' '.join(tokens))\n    print('\\n'.join(lines))\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nconst raw = fs.readFileSync(0, 'utf8').trim();\nif (raw) {\n  const n = Number(raw);\n  const lines = [];\n  for (let i = 1; i <= n; i++) {\n    const tokens = [];\n    for (let j = 1; j <= i; j++) {\n      if (i === n || j === 1 || j === i) tokens.push(String(j));\n      else tokens.push(' '.repeat(String(j).length));\n    }\n    lines.push(' '.repeat(n - i) + tokens.join(' '));\n  }\n  console.log(lines.join('\\n'));\n}\n`,
    },
    solutionExplanation:
      'For each row i from 1 to n, prepend (n - i) spaces and build column tokens 1..i: keep str(j) on the perimeter (j == 1, j == i, or i == n) and replace interior tokens with spaces of matching width, joined by single spaces.',
    referenceTimeComplexity: 'O(n^2)',
    referenceSpaceComplexity: 'O(n)',
  },

  'fund-recursive-digit-root': {
    problemId: 'fund-recursive-digit-root',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'Zero input',
        input: '0 5',
        expectedOutput: '0 1',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'Large repeat factor',
        input: '123 10000',
        expectedOutput: '6 2',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `import sys\n\ndef rec(val: int, steps: int) -> tuple[int, int]:\n    if val < 10:\n        return val, steps\n    return rec(sum(int(c) for c in str(val)), steps + 1)\n\ndef solve():\n    parts = sys.stdin.read().split()\n    if len(parts) < 2:\n        return\n    num_str, k = parts[0], int(parts[1])\n    if len(num_str) == 1 and k == 1:\n        print(f'{int(num_str)} 0')\n        return\n    first = sum(int(c) for c in num_str) * k\n    root, steps = rec(first, 1)\n    print(f'{root} {steps}')\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nfunction rec(val, steps) {\n  if (val < 10) return [val, steps];\n  let s = 0;\n  for (const ch of String(val)) s += Number(ch);\n  return rec(s, steps + 1);\n}\nconst parts = fs.readFileSync(0, 'utf8').trim().split(/\\s+/);\nif (parts.length >= 2) {\n  const numStr = parts[0], k = Number(parts[1]);\n  if (numStr.length === 1 && k === 1) console.log(numStr + ' 0');\n  else {\n    let sumDigits = 0;\n    for (const ch of numStr) sumDigits += Number(ch);\n    const [root, steps] = rec(sumDigits * k, 1);\n    console.log(root + ' ' + steps);\n  }\n}\n`,
    },
    solutionExplanation:
      'Avoid constructing P physically when k is large: compute sum(digits of num) once and multiply by k for the first step, then recursively reduce until < 10.',
    referenceTimeComplexity: 'O(len(num))',
    referenceSpaceComplexity: 'O(log(sum))',
  },

  'ds-subarray-equilibrium-prefix': {
    problemId: 'ds-subarray-equilibrium-prefix',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'No equilibrium index',
        input: '3 1\n1 2 4\n1 2',
        expectedOutput: '-1\n6',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'Single element array',
        input: '1 1\n42\n0 0',
        expectedOutput: '0\n42',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `import sys\n\ndef solve():\n    data = list(map(int, sys.stdin.read().split()))\n    if len(data) < 2:\n        return\n    n, q = data[0], data[1]\n    nums = data[2:2+n]\n    pref = [0] * (n + 1)\n    for i, x in enumerate(nums):\n        pref[i + 1] = pref[i] + x\n    total = pref[n]\n    pivot = -1\n    for i in range(n):\n        if pref[i] == total - pref[i + 1]:\n            pivot = i\n            break\n    out = [str(pivot)]\n    idx = 2 + n\n    for _ in range(q):\n        l, r = data[idx], data[idx + 1]\n        idx += 2\n        out.append(str(pref[r + 1] - pref[l]))\n    print('\\n'.join(out))\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nconst d = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nif (d.length >= 2) {\n  const n = d[0], q = d[1];\n  const pref = new Array(n + 1).fill(0);\n  for (let i = 0; i < n; i++) pref[i + 1] = pref[i] + d[2 + i];\n  const total = pref[n];\n  let pivot = -1;\n  for (let i = 0; i < n; i++) {\n    if (pref[i] === total - pref[i + 1]) { pivot = i; break; }\n  }\n  const out = [String(pivot)];\n  let idx = 2 + n;\n  for (let i = 0; i < q; i++) {\n    const l = d[idx], r = d[idx + 1]; idx += 2;\n    out.push(String(pref[r + 1] - pref[l]));\n  }\n  console.log(out.join('\\n'));\n}\n`,
    },
    solutionExplanation:
      'Construct a 1-indexed prefix sum array pref[i] = sum(nums[0..i-1]). Left sum at i is pref[i], right sum is total - pref[i+1], and each range query [l, r] is answered in O(1) as pref[r+1] - pref[l].',
    referenceTimeComplexity: 'O(n + q)',
    referenceSpaceComplexity: 'O(n)',
  },

  'ds-longest-unique-substring': {
    problemId: 'ds-longest-unique-substring',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'Empty input boundary',
        input: '',
        expectedOutput: '0 EMPTY',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'Spaces inside substring',
        input: 'ab cdef a',
        expectedOutput: '7 ab cdef',
        isBoundary: false,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `import sys\n\ndef solve():\n    s = sys.stdin.read().rstrip('\\r\\n')\n    if not s:\n        print('0 EMPTY')\n        return\n    last = {}\n    left = 0\n    best_len = 0\n    best_start = 0\n    for right, ch in enumerate(s):\n        if ch in last and last[ch] >= left:\n            left = last[ch] + 1\n        last[ch] = right\n        cur_len = right - left + 1\n        if cur_len > best_len:\n            best_len = cur_len\n            best_start = left\n    print(f'{best_len} {s[best_start:best_start + best_len]}')\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nconst s = fs.readFileSync(0, 'utf8').replace(/\\r?\\n$/, '');\nif (!s) console.log('0 EMPTY');\nelse {\n  const last = new Map();\n  let left = 0, bestLen = 0, bestStart = 0;\n  for (let r = 0; r < s.length; r++) {\n    const ch = s[r];\n    if (last.has(ch) && last.get(ch) >= left) left = last.get(ch) + 1;\n    last.set(ch, r);\n    if (r - left + 1 > bestLen) { bestLen = r - left + 1; bestStart = left; }\n  }\n  console.log(bestLen + ' ' + s.slice(bestStart, bestStart + bestLen));\n}\n`,
    },
    solutionExplanation:
      'Maintain a sliding window [left..right] with a character->lastIndex dictionary. Whenever s[right] appeared at >= left, jump left past that occurrence; strictly updating best on cur_len > best_len preserves the leftmost tie.',
    referenceTimeComplexity: 'O(n)',
    referenceSpaceComplexity: 'O(min(n, charset))',
  },

  'ds-reverse-linked-list-k': {
    problemId: 'ds-reverse-linked-list-k',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'Empty list boundary',
        input: '0 3',
        expectedOutput: 'EMPTY',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'k = 1 keeps order',
        input: '4 1\n10 20 30 40',
        expectedOutput: '10 20 30 40',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `import sys\n\nclass Node:\n    def __init__(self, val: int, nxt=None):\n        self.val = val\n        self.next = nxt\n\ndef reverse_k(head, k):\n    dummy = Node(0, head)\n    group_prev = dummy\n    while True:\n        kth = group_prev\n        for _ in range(k):\n            kth = kth.next\n            if not kth:\n                return dummy.next\n        group_next = kth.next\n        prev, curr = group_next, group_prev.next\n        while curr is not group_next:\n            nxt = curr.next\n            curr.next = prev\n            prev = curr\n            curr = nxt\n        tail = group_prev.next\n        group_prev.next = kth\n        group_prev = tail\n\ndef solve():\n    d = list(map(int, sys.stdin.read().split()))\n    if len(d) < 2 or d[0] == 0:\n        print('EMPTY')\n        return\n    n, k = d[0], d[1]\n    dummy = Node(0)\n    cur = dummy\n    for v in d[2:2+n]:\n        cur.next = Node(v)\n        cur = cur.next\n    res = reverse_k(dummy.next, k)\n    out = []\n    while res:\n        out.append(str(res.val))\n        res = res.next\n    print(' '.join(out))\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nclass Node { constructor(v, n = null) { this.val = v; this.next = n; } }\nconst d = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nif (!d[0]) console.log('EMPTY');\nelse {\n  const n = d[0], k = d[1];\n  const dummy = new Node(0);\n  let cur = dummy;\n  for (let i = 0; i < n; i++) { cur.next = new Node(d[2 + i]); cur = cur.next; }\n  let groupPrev = dummy;\n  while (true) {\n    let kth = groupPrev;\n    for (let i = 0; i < k && kth; i++) kth = kth.next;\n    if (!kth) break;\n    const groupNext = kth.next;\n    let prev = groupNext, node = groupPrev.next;\n    while (node !== groupNext) {\n      const nxt = node.next; node.next = prev; prev = node; node = nxt;\n    }\n    const tail = groupPrev.next;\n    groupPrev.next = kth;\n    groupPrev = tail;\n  }\n  const out = []; let p = dummy.next;\n  while (p) { out.push(p.val); p = p.next; }\n  console.log(out.join(' '));\n}\n`,
    },
    solutionExplanation:
      'Use a dummy sentinel before head. Advance k steps to verify a full group exists before reversing pointers in place with O(1) extra space.',
    referenceTimeComplexity: 'O(n)',
    referenceSpaceComplexity: 'O(1) auxiliary',
  },

  'ds-balanced-brackets-min-rem': {
    problemId: 'ds-balanced-brackets-min-rem',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'Empty bracket string',
        input: '',
        expectedOutput: 'VALID -1',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'Unclosed opening bracket remaining',
        input: '({}[]',
        expectedOutput: 'INVALID 0',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `import sys\n\ndef solve():\n    s = sys.stdin.read().strip()\n    pair = {')': '(', ']': '[', '}': '{'}\n    st = []\n    for idx, ch in enumerate(s):\n        if ch in '([{':\n            st.append((ch, idx))\n        elif ch in pair:\n            if not st or st[-1][0] != pair[ch]:\n                print(f'INVALID {idx}')\n                return\n            st.pop()\n    if st:\n        print(f'INVALID {st[-1][1]}')\n    else:\n        print('VALID -1')\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nconst s = fs.readFileSync(0, 'utf8').trim();\nconst pair = { ')': '(', ']': '[', '}': '{' };\nconst st = [];\nlet err = -1;\nfor (let i = 0; i < s.length; i++) {\n  const ch = s[i];\n  if (ch === '(' || ch === '[' || ch === '{') st.push([ch, i]);\n  else if (pair[ch]) {\n    if (!st.length || st[st.length - 1][0] !== pair[ch]) { err = i; break; }\n    st.pop();\n  }\n}\nif (err !== -1) console.log('INVALID ' + err);\nelse if (st.length) console.log('INVALID ' + st[st.length - 1][1]);\nelse console.log('VALID -1');\n`,
    },
    solutionExplanation:
      'Push (char, index) onto a stack for opening delimiters. On closing delimiters, check top match or report current index immediately; at EOF, report the top remaining unclosed bracket index if any.',
    referenceTimeComplexity: 'O(n)',
    referenceSpaceComplexity: 'O(n)',
  },

  'ds-sliding-window-max-deque': {
    problemId: 'ds-sliding-window-max-deque',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'Strictly decreasing array',
        input: '5 3\n10 8 6 4 2',
        expectedOutput: '10 8 6',
        isBoundary: false,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'k = n full array window',
        input: '4 4\n-5 -2 -9 -1',
        expectedOutput: '-1',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `from collections import deque\nimport sys\n\ndef solve():\n    d = list(map(int, sys.stdin.read().split()))\n    if len(d) < 2:\n        return\n    n, k = d[0], d[1]\n    nums = d[2:2+n]\n    dq = deque()\n    out = []\n    for i, x in enumerate(nums):\n        while dq and dq[0] <= i - k:\n            dq.popleft()\n        while dq and nums[dq[-1]] <= x:\n            dq.pop()\n        dq.append(i)\n        if i >= k - 1:\n            out.append(str(nums[dq[0]]))\n    print(' '.join(out))\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nconst d = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconst n = d[0], k = d[1], nums = d.slice(2, 2 + n);\nconst dq = []; let head = 0; const out = [];\nfor (let i = 0; i < n; i++) {\n  while (head < dq.length && dq[head] <= i - k) head++;\n  while (head < dq.length && nums[dq[dq.length - 1]] <= nums[i]) dq.pop();\n  dq.push(i);\n  if (i >= k - 1) out.push(nums[dq[head]]);\n}\nconsole.log(out.join(' '));\n`,
    },
    solutionExplanation:
      'Store array indices in a monotonically decreasing deque. Evict stale indices (<= i - k) from the front, pop smaller values from the back, and read the front index once i >= k - 1.',
    referenceTimeComplexity: 'O(n)',
    referenceSpaceComplexity: 'O(k)',
  },

  'ds-bst-validate-lca': {
    problemId: 'ds-bst-validate-lca',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'Single-child skewed valid BST',
        input: '5\n10 5 null 2 null\n2 10',
        expectedOutput: 'VALID_BST 10',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'Subtree violation deeper than parent',
        input: '7\n10 5 15 null 12 null null\n5 12',
        expectedOutput: 'INVALID_BST 5',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `import sys\nfrom collections import deque\nsys.setrecursionlimit(100000)\n\nclass TreeNode:\n    def __init__(self, val: int):\n        self.val = val\n        self.left = None\n        self.right = None\n\ndef solve():\n    tokens = sys.stdin.read().split()\n    if not tokens:\n        return\n    m = int(tokens[0])\n    vals = tokens[1:1+m]\n    p = int(tokens[1+m])\n    q = int(tokens[2+m])\n    root = None if vals[0] == 'null' else TreeNode(int(vals[0]))\n    if root:\n        dq = deque([root])\n        idx = 1\n        while dq and idx < m:\n            node = dq.popleft()\n            if idx < m:\n                if vals[idx] != 'null':\n                    node.left = TreeNode(int(vals[idx]))\n                    dq.append(node.left)\n                idx += 1\n            if idx < m:\n                if vals[idx] != 'null':\n                    node.right = TreeNode(int(vals[idx]))\n                    dq.append(node.right)\n                idx += 1\n    def is_bst(node, lo, hi):\n        if not node:\n            return True\n        if not (lo < node.val < hi):\n            return False\n        return is_bst(node.left, lo, node.val) and is_bst(node.right, node.val, hi)\n    def lca(node):\n        if not node or node.val == p or node.val == q:\n            return node\n        left = lca(node.left)\n        right = lca(node.right)\n        if left and right:\n            return node\n        return left or right\n    valid_label = 'VALID_BST' if is_bst(root, float('-inf'), float('inf')) else 'INVALID_BST'\n    ans = lca(root)\n    print(f'{valid_label} {ans.val}')\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nconst tokens = fs.readFileSync(0, 'utf8').trim().split(/\\s+/);\nif (tokens[0]) {\n  const m = Number(tokens[0]);\n  const vals = tokens.slice(1, 1 + m);\n  const p = Number(tokens[1 + m]), q = Number(tokens[2 + m]);\n  const make = (v) => ({ val: v, left: null, right: null });\n  const root = vals[0] === 'null' ? null : make(Number(vals[0]));\n  if (root) {\n    const dq = [root]; let idx = 1, h = 0;\n    while (h < dq.length && idx < m) {\n      const node = dq[h++];\n      if (idx < m) { if (vals[idx] !== 'null') { node.left = make(Number(vals[idx])); dq.push(node.left); } idx++; }\n      if (idx < m) { if (vals[idx] !== 'null') { node.right = make(Number(vals[idx])); dq.push(node.right); } idx++; }\n    }\n  }\n  const isBst = (n, lo, hi) => !n || (lo < n.val && n.val < hi && isBst(n.left, lo, n.val) && isBst(n.right, n.val, hi));\n  const lca = (n) => { if (!n || n.val === p || n.val === q) return n; const l = lca(n.left), r = lca(n.right); return l && r ? n : (l || r); };\n  console.log((isBst(root, -Infinity, Infinity) ? 'VALID_BST' : 'INVALID_BST') + ' ' + lca(root).val);\n}\n`,
    },
    solutionExplanation:
      'Reconstruct the binary tree via BFS queue, validate BST bounds recursively using strict (lo, hi) intervals propagated down subtrees, and compute general binary tree LCA since invalid BSTs cannot rely on BST ordering.',
    referenceTimeComplexity: 'O(n)',
    referenceSpaceComplexity: 'O(n)',
  },

  'ds-kth-largest-merge-intervals': {
    problemId: 'ds-kth-largest-merge-intervals',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'k = 1 single maximum',
        input: '5 1\n-10 -3 -7 -1 -8',
        expectedOutput: '-1\n-1',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'k = n full sort descending',
        input: '4 4\n4 1 3 2',
        expectedOutput: '1\n4 3 2 1',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `import heapq\nimport sys\n\ndef solve():\n    d = list(map(int, sys.stdin.read().split()))\n    if len(d) < 2:\n        return\n    n, k = d[0], d[1]\n    heap = []\n    for x in d[2:2+n]:\n        if len(heap) < k:\n            heapq.heappush(heap, x)\n        elif x > heap[0]:\n            heapq.heapreplace(heap, x)\n    top_desc = sorted(heap, reverse=True)\n    print(top_desc[-1])\n    print(' '.join(map(str, top_desc)))\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nconst d = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconst n = d[0], k = d[1], nums = d.slice(2, 2 + n);\nconst h = [];\nconst swap = (i, j) => { const t = h[i]; h[i] = h[j]; h[j] = t; };\nconst push = (v) => { h.push(v); let i = h.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (h[p] <= h[i]) break; swap(p, i); i = p; } };\nconst pop = () => { const top = h[0], last = h.pop(); if (h.length) { h[0] = last; let i = 0; while (true) { let s = i, l = 2*i+1, r = 2*i+2; if (l < h.length && h[l] < h[s]) s = l; if (r < h.length && h[r] < h[s]) s = r; if (s === i) break; swap(i, s); i = s; } } return top; };\nfor (const x of nums) { if (h.length < k) push(x); else if (x > h[0]) { pop(); push(x); } }\nh.sort((a, b) => b - a);\nconsole.log(h[h.length - 1]);\nconsole.log(h.join(' '));\n`,
    },
    solutionExplanation:
      'Maintain a min-heap of at most k items: push until size k, then replace root whenever a larger item arrives. Sort the remaining k heap entries descending.',
    referenceTimeComplexity: 'O(n log k)',
    referenceSpaceComplexity: 'O(k)',
  },

  'alg-binary-search-capacity': {
    problemId: 'alg-binary-search-capacity',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'd = 1 single day sums all',
        input: '4 1\n5 10 15 20',
        expectedOutput: '50',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'Optimal split among equal weights',
        input: '6 3\n10 10 10 10 10 10',
        expectedOutput: '20',
        isBoundary: false,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `import sys\n\ndef solve():\n    d = list(map(int, sys.stdin.read().split()))\n    if len(d) < 2:\n        return\n    n, days = d[0], d[1]\n    w = d[2:2+n]\n    lo, hi = max(w), sum(w)\n    while lo < hi:\n        mid = (lo + hi) // 2\n        used, cur = 1, 0\n        for x in w:\n            if cur + x > mid:\n                used += 1\n                cur = x\n            else:\n                cur += x\n        if used <= days:\n            hi = mid\n        else:\n            lo = mid + 1\n    print(lo)\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nconst d = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconst n = d[0], days = d[1], w = d.slice(2, 2 + n);\nlet lo = Math.max(...w), hi = w.reduce((a, b) => a + b, 0);\nwhile (lo < hi) {\n  const mid = Math.floor((lo + hi) / 2);\n  let used = 1, cur = 0;\n  for (const x of w) { if (cur + x > mid) { used++; cur = x; } else cur += x; }\n  if (used <= days) hi = mid; else lo = mid + 1;\n}\nconsole.log(lo);\n`,
    },
    solutionExplanation:
      'Feasibility is monotonic in daily capacity C across [max(weights), sum(weights)]. Greedily pack consecutive jobs into days for a candidate capacity and binary search the smallest feasible C.',
    referenceTimeComplexity: 'O(n log(sum(weights)))',
    referenceSpaceComplexity: 'O(1)',
  },

  'alg-three-sum-triplets': {
    problemId: 'alg-three-sum-triplets',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'Empty array n = 0',
        input: '0',
        expectedOutput: 'NONE',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'All zeros array',
        input: '5\n0 0 0 0 0',
        expectedOutput: '0 0 0',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `import sys\n\ndef solve():\n    d = list(map(int, sys.stdin.read().split()))\n    if not d or d[0] == 0:\n        print('NONE')\n        return\n    n = d[0]\n    nums = sorted(d[1:1+n])\n    res = []\n    for i in range(n - 2):\n        if i > 0 and nums[i] == nums[i - 1]:\n            continue\n        if nums[i] > 0:\n            break\n        l, r = i + 1, n - 1\n        while l < r:\n            s = nums[i] + nums[l] + nums[r]\n            if s == 0:\n                res.append(f'{nums[i]} {nums[l]} {nums[r]}')\n                l += 1\n                r -= 1\n                while l < r and nums[l] == nums[l - 1]: l += 1\n                while l < r and nums[r] == nums[r + 1]: r -= 1\n            elif s < 0:\n                l += 1\n            else:\n                r -= 1\n    print('\\n'.join(res) if res else 'NONE')\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nconst d = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nif (!d[0]) console.log('NONE');\nelse {\n  const n = d[0], nums = d.slice(1, 1 + n).sort((a, b) => a - b);\n  const res = [];\n  for (let i = 0; i < n - 2; i++) {\n    if (i > 0 && nums[i] === nums[i - 1]) continue;\n    if (nums[i] > 0) break;\n    let l = i + 1, r = n - 1;\n    while (l < r) {\n      const s = nums[i] + nums[l] + nums[r];\n      if (s === 0) {\n        res.push(\`\${nums[i]} \${nums[l]} \${nums[r]}\`);\n        l++; r--;\n        while (l < r && nums[l] === nums[l - 1]) l++;\n        while (l < r && nums[r] === nums[r + 1]) r--;\n      } else if (s < 0) l++; else r--;\n    }\n  }\n  console.log(res.length ? res.join('\\n') : 'NONE');\n}\n`,
    },
    solutionExplanation:
      'Sort the array first, fix the smallest element nums[i] while skipping consecutive duplicates, and scan remaining pairs with two converging pointers.',
    referenceTimeComplexity: 'O(n^2)',
    referenceSpaceComplexity: 'O(1) extra',
  },

  'alg-greedy-interval-scheduling': {
    problemId: 'alg-greedy-interval-scheduling',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'All concurrent intervals',
        input: '3\n1 10\n2 9\n3 8',
        expectedOutput: '1 3',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'Back-to-back touching endpoints',
        input: '3\n1 5\n5 10\n10 15',
        expectedOutput: '3 1',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `import sys\n\ndef solve():\n    d = list(map(int, sys.stdin.read().split()))\n    if not d or d[0] == 0:\n        print('0 0')\n        return\n    n = d[0]\n    intervals = [(d[1 + 2*i], d[2 + 2*i]) for i in range(n)]\n    by_end = sorted(intervals, key=lambda x: (x[1], x[0]))\n    max_single = 0\n    last_end = -1\n    for s, e in by_end:\n        if s >= last_end:\n            max_single += 1\n            last_end = e\n    events = []\n    for s, e in intervals:\n        events.append((s, 1))\n        events.append((e, -1))\n    events.sort(key=lambda x: (x[0], x[1]))\n    cur = 0\n    rooms = 0\n    for _, delta in events:\n        cur += delta\n        if cur > rooms:\n            rooms = cur\n    print(f'{max_single} {rooms}')\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nconst d = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nif (!d[0]) console.log('0 0');\nelse {\n  const n = d[0], iv = [];\n  for (let i = 0; i < n; i++) iv.push([d[1 + 2*i], d[2 + 2*i]]);\n  const byEnd = [...iv].sort((a, b) => a[1] - b[1] || a[0] - b[0]);\n  let maxSingle = 0, lastEnd = -1;\n  for (const [s, e] of byEnd) if (s >= lastEnd) { maxSingle++; lastEnd = e; }\n  const ev = [];\n  for (const [s, e] of iv) { ev.push([s, 1]); ev.push([e, -1]); }\n  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);\n  let cur = 0, rooms = 0;\n  for (const [, delta] of ev) { cur += delta; if (cur > rooms) rooms = cur; }\n  console.log(maxSingle + ' ' + rooms);\n}\n`,
    },
    solutionExplanation:
      'Sort by earliest finishing time to maximize single-room compatible intervals. Separately run a chronological sweep-line sorting end (-1) before start (+1) at equal timestamps to obtain minimum concurrent rooms.',
    referenceTimeComplexity: 'O(n log n)',
    referenceSpaceComplexity: 'O(n)',
  },

  'alg-backtracking-combination-sum': {
    problemId: 'alg-backtracking-combination-sum',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'Exact single element match',
        input: '4 5\n5 5 5 5',
        expectedOutput: '5',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'Multiple unique pairs',
        input: '5 5\n2 5 2 1 2',
        expectedOutput: '1 2 2\n5',
        isBoundary: false,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `import sys\n\ndef solve():\n    d = list(map(int, sys.stdin.read().split()))\n    if len(d) < 2:\n        return\n    n, target = d[0], d[1]\n    cands = sorted(d[2:2+n])\n    res = []\n    path = []\n    def bt(start, rem):\n        if rem == 0:\n            res.append(' '.join(map(str, path)))\n            return\n        for i in range(start, n):\n            if i > start and cands[i] == cands[i - 1]:\n                continue\n            if cands[i] > rem:\n                break\n            path.append(cands[i])\n            bt(i + 1, rem - cands[i])\n            path.pop()\n    bt(0, target)\n    print('\\n'.join(res) if res else 'NONE')\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nconst d = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconst n = d[0], target = d[1], cands = d.slice(2, 2 + n).sort((a, b) => a - b);\nconst res = [], path = [];\nfunction bt(start, rem) {\n  if (rem === 0) { res.push(path.join(' ')); return; }\n  for (let i = start; i < n; i++) {\n    if (i > start && cands[i] === cands[i - 1]) continue;\n    if (cands[i] > rem) break;\n    path.push(cands[i]); bt(i + 1, rem - cands[i]); path.pop();\n  }\n}\nbt(0, target);\nconsole.log(res.length ? res.join('\\n') : 'NONE');\n`,
    },
    solutionExplanation:
      'Sorting enables early pruning when cands[i] > rem and deduplicates sibling choices with i > start && cands[i] == cands[i - 1].',
    referenceTimeComplexity: 'O(2^n)',
    referenceSpaceComplexity: 'O(n) recursion depth',
  },

  'alg-dp-knapsack-budget': {
    problemId: 'alg-dp-knapsack-budget',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'Zero initiatives n = 0',
        input: '0 100',
        expectedOutput: '0',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'Tight knapsack preference',
        input: '4 7\n1 1\n3 4\n4 5\n5 7',
        expectedOutput: '9',
        isBoundary: false,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `import sys\n\ndef solve():\n    d = list(map(int, sys.stdin.read().split()))\n    if len(d) < 2:\n        return\n    n, budget = d[0], d[1]\n    dp = [0] * (budget + 1)\n    for i in range(n):\n        c = d[2 + 2*i]\n        v = d[3 + 2*i]\n        if c > budget:\n            continue\n        for b in range(budget, c - 1, -1):\n            cand = dp[b - c] + v\n            if cand > dp[b]:\n                dp[b] = cand\n    print(dp[budget])\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nconst d = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconst n = d[0], budget = d[1];\nconst dp = new Array(budget + 1).fill(0);\nfor (let i = 0; i < n; i++) {\n  const c = d[2 + 2*i], v = d[3 + 2*i];\n  if (c > budget) continue;\n  for (let b = budget; b >= c; b--) {\n    if (dp[b - c] + v > dp[b]) dp[b] = dp[b - c] + v;\n  }\n}\nconsole.log(dp[budget]);\n`,
    },
    solutionExplanation:
      'Use a 1D rolling DP table iterating capacity backwards from B down to cost[i] so every item is considered at most once.',
    referenceTimeComplexity: 'O(n * B)',
    referenceSpaceComplexity: 'O(B)',
  },

  'alg-graph-bfs-shortest-path': {
    problemId: 'alg-graph-bfs-shortest-path',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'Source equals target s = t',
        input: '3 1 2 2\n0 1',
        expectedOutput: '0 2',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'Zero edges graph',
        input: '5 0 0 4',
        expectedOutput: '-1 5',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `from collections import deque\nimport sys\n\ndef solve():\n    d = list(map(int, sys.stdin.read().split()))\n    if len(d) < 4:\n        return\n    v, e, s, t = d[0], d[1], d[2], d[3]\n    adj = [[] for _ in range(v)]\n    for i in range(e):\n        a, b = d[4 + 2*i], d[5 + 2*i]\n        adj[a].append(b)\n        adj[b].append(a)\n    dist = [-1] * v\n    dist[s] = 0\n    dq = deque([s])\n    while dq:\n        u = dq.popleft()\n        if u == t:\n            break\n        for nxt in adj[u]:\n            if dist[nxt] == -1:\n                dist[nxt] = dist[u] + 1\n                dq.append(nxt)\n    vis = [False] * v\n    comps = 0\n    for start in range(v):\n        if not vis[start]:\n            comps += 1\n            stack = [start]\n            vis[start] = True\n            while stack:\n                cur = stack.pop()\n                for nxt in adj[cur]:\n                    if not vis[nxt]:\n                        vis[nxt] = True\n                        stack.append(nxt)\n    print(f'{dist[t]} {comps}')\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nconst d = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconst v = d[0], e = d[1], s = d[2], t = d[3];\nconst adj = Array.from({ length: v }, () => []);\nfor (let i = 0; i < e; i++) { const a = d[4 + 2*i], b = d[5 + 2*i]; adj[a].push(b); adj[b].push(a); }\nconst dist = new Array(v).fill(-1); dist[s] = 0;\nconst q = [s]; let h = 0;\nwhile (h < q.length) { const u = q[h++]; if (u === t) break; for (const nxt of adj[u]) if (dist[nxt] === -1) { dist[nxt] = dist[u] + 1; q.push(nxt); } }\nconst vis = new Array(v).fill(false); let comps = 0;\nfor (let i = 0; i < v; i++) {\n  if (!vis[i]) { comps++; const st = [i]; vis[i] = true; while (st.length) { const u = st.pop(); for (const nxt of adj[u]) if (!vis[nxt]) { vis[nxt] = true; st.push(nxt); } } }\n}\nconsole.log(dist[t] + ' ' + comps);\n`,
    },
    solutionExplanation:
      'Run unweighted BFS from source s tracking level distances until target t is popped, and run an iterative DFS sweep across all vertices to count connected components cleanly without recursion depth overflow.',
    referenceTimeComplexity: 'O(V + E)',
    referenceSpaceComplexity: 'O(V + E)',
  },

  'oop-lru-cache-simulator': {
    problemId: 'oop-lru-cache-simulator',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'Capacity 1 frequent eviction',
        input: '1 5\nPUT 2 1\nGET 2\nPUT 3 2\nGET 2\nGET 3',
        expectedOutput: '1\n-1\n2',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'PUT only returns NO_GETS',
        input: '2 2\nPUT 1 10\nPUT 2 20',
        expectedOutput: 'NO_GETS',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `from collections import OrderedDict\nimport sys\n\nclass LRUCache:\n    def __init__(self, capacity: int):\n        self.capacity = capacity\n        self.od = OrderedDict()\n\n    def get(self, key: int) -> int:\n        if key not in self.od:\n            return -1\n        self.od.move_to_end(key)\n        return self.od[key]\n\n    def put(self, key: int, value: int) -> None:\n        if key in self.od:\n            self.od.move_to_end(key)\n        self.od[key] = value\n        if len(self.od) > self.capacity:\n            self.od.popitem(last=False)\n\ndef solve():\n    lines = [ln.strip() for ln in sys.stdin.read().splitlines() if ln.strip()]\n    if not lines:\n        return\n    cap, q = map(int, lines[0].split())\n    cache = LRUCache(cap)\n    out = []\n    for ln in lines[1:1+q]:\n        parts = ln.split()\n        if parts[0] == 'GET':\n            out.append(str(cache.get(int(parts[1]))))\n        elif parts[0] == 'PUT':\n            cache.put(int(parts[1]), int(parts[2]))\n    print('\\n'.join(out) if out else 'NO_GETS')\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nclass LRUCache {\n  constructor(capacity) { this.capacity = capacity; this.map = new Map(); }\n  get(key) {\n    if (!this.map.has(key)) return -1;\n    const val = this.map.get(key);\n    this.map.delete(key); this.map.set(key, val);\n    return val;\n  }\n  put(key, val) {\n    if (this.map.has(key)) this.map.delete(key);\n    this.map.set(key, val);\n    if (this.map.size > this.capacity) {\n      const oldest = this.map.keys().next().value;\n      this.map.delete(oldest);\n    }\n  }\n}\nconst lines = fs.readFileSync(0, 'utf8').trim().split(/\\r?\\n/).filter(Boolean);\nconst [cap, q] = lines[0].split(/\\s+/).map(Number);\nconst c = new LRUCache(cap), out = [];\nfor (let i = 1; i <= q; i++) {\n  const [op, a, b] = lines[i].split(/\\s+/);\n  if (op === 'GET') out.push(String(c.get(Number(a))));\n  else if (op === 'PUT') c.put(Number(a), Number(b));\n}\nconsole.log(out.length ? out.join('\\n') : 'NO_GETS');\n`,
    },
    solutionExplanation:
      'Combine a hash map with an ordered doubly-linked list (or OrderedDict/ES6 Map insertion-order move-to-back) so both lookup and eviction run in O(1) time.',
    referenceTimeComplexity: 'O(1) per operation',
    referenceSpaceComplexity: 'O(capacity)',
  },

  'math-sieve-gcd-modpow': {
    problemId: 'math-sieve-gcd-modpow',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'Large exponent modular arithmetic',
        input: '100 2 1000000000',
        expectedOutput: '25 2 140625001',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'Upper n = 200000 sieve speed check',
        input: '200000 1000000007 5',
        expectedOutput: '17984 1 0',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `import math\nimport sys\nMOD = 1_000_000_007\n\ndef count_primes(n: int) -> int:\n    if n < 2:\n        return 0\n    sieve = bytearray([1]) * (n + 1)\n    sieve[0] = sieve[1] = 0\n    for p in range(2, int(n ** 0.5) + 1):\n        if sieve[p]:\n            sieve[p*p:n+1:p] = bytearray(len(range(p*p, n+1, p)))\n    return sum(sieve)\n\ndef mod_pow(a: int, b: int) -> int:\n    res = 1\n    base = a % MOD\n    exp = b\n    while exp > 0:\n        if exp & 1:\n            res = (res * base) % MOD\n        base = (base * base) % MOD\n        exp >>= 1\n    return res\n\ndef solve():\n    parts = list(map(int, sys.stdin.read().split()))\n    if len(parts) < 3:\n        return\n    n, a, b = parts[0], parts[1], parts[2]\n    print(f'{count_primes(n)} {math.gcd(a, b)} {mod_pow(a, b)}')\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nconst MOD = 1000000007n;\nconst p = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconst n = p[0], a = p[1], b = p[2];\nlet primes = 0;\nif (n >= 2) {\n  const s = new Uint8Array(n + 1); s.fill(1); s[0] = 0; s[1] = 0;\n  for (let i = 2; i * i <= n; i++) if (s[i]) for (let j = i * i; j <= n; j += i) s[j] = 0;\n  for (let i = 2; i <= n; i++) primes += s[i];\n}\nlet x = a, y = b; while (y) { const t = x % y; x = y; y = t; }\nlet res = 1n, base = BigInt(a) % MOD, exp = BigInt(b);\nwhile (exp > 0n) { if (exp & 1n) res = (res * base) % MOD; base = (base * base) % MOD; exp >>= 1n; }\nconsole.log(\`\${primes} \${x} \${res}\`);\n`,
    },
    solutionExplanation:
      'Mark multiples starting at p*p in the Sieve of Eratosthenes, compute Euclidean GCD, and square-and-multiply modulo 10^9 + 7.',
    referenceTimeComplexity: 'O(n log log n + log b)',
    referenceSpaceComplexity: 'O(n)',
  },

  'bit-single-pair-xor-popcount': {
    problemId: 'bit-single-pair-xor-popcount',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'Non-power-of-two with multiple bits',
        input: '7\n15 8 15 13 8 4 4',
        expectedOutput: '13 3 NO',
        isBoundary: false,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'Single element n = 1 power of two (1)',
        input: '1\n1',
        expectedOutput: '1 1 YES',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `import sys\n\ndef solve():\n    d = list(map(int, sys.stdin.read().split()))\n    if not d:\n        return\n    n = d[0]\n    xor_val = 0\n    for x in d[1:1+n]:\n        xor_val ^= x\n    bits = xor_val.bit_count()\n    is_p2 = 'YES' if (xor_val > 0 and (xor_val & (xor_val - 1)) == 0) else 'NO'\n    print(f'{xor_val} {bits} {is_p2}')\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nconst d = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconst n = d[0]; let x = 0;\nfor (let i = 0; i < n; i++) x ^= d[1 + i];\nlet t = x, bits = 0; while (t > 0) { t &= (t - 1); bits++; }\nconst p2 = x > 0 && (x & (x - 1)) === 0 ? 'YES' : 'NO';\nconsole.log(\`\${x} \${bits} \${p2}\`);\n`,
    },
    solutionExplanation:
      'Paired occurrences cancel out under XOR (a ^ a = 0), leaving the unique number in O(1) extra space. Clear lowest set bit via n & (n - 1) to count 1-bits and verify power-of-two.',
    referenceTimeComplexity: 'O(n)',
    referenceSpaceComplexity: 'O(1)',
  },

  'str-run-length-palindrome-check': {
    problemId: 'str-run-length-palindrome-check',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'Empty string edge case',
        input: '',
        expectedOutput: 'EMPTY\nPALINDROME',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'Tie compression length keeps original',
        input: 'aabbcc',
        expectedOutput: 'aabbcc\nNOT_PALINDROME',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `import sys\n\ndef solve():\n    s = sys.stdin.read().rstrip('\\r\\n')\n    if not s:\n        print('EMPTY')\n        print('PALINDROME')\n        return\n    parts = []\n    i = 0\n    n = len(s)\n    while i < n:\n        j = i\n        while j < n and s[j] == s[i]:\n            j += 1\n        parts.append(f'{s[i]}{j - i}')\n        i = j\n    comp = ''.join(parts)\n    first_line = comp if len(comp) < len(s) else s\n    l, r = 0, n - 1\n    ok = True\n    while l < r:\n        while l < r and not s[l].isalnum(): l += 1\n        while l < r and not s[r].isalnum(): r -= 1\n        if s[l].lower() != s[r].lower():\n            ok = False\n            break\n        l += 1\n        r -= 1\n    print(first_line)\n    print('PALINDROME' if ok else 'NOT_PALINDROME')\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nconst s = fs.readFileSync(0, 'utf8').replace(/\\r?\\n$/, '');\nif (!s) { console.log('EMPTY'); console.log('PALINDROME'); }\nelse {\n  let comp = '';\n  for (let i = 0; i < s.length;) { let j = i; while (j < s.length && s[j] === s[i]) j++; comp += s[i] + (j - i); i = j; }\n  const clean = s.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();\n  let l = 0, r = clean.length - 1, ok = true;\n  while (l < r) if (clean[l++] !== clean[r--]) { ok = false; break; }\n  console.log(comp.length < s.length ? comp : s);\n  console.log(ok ? 'PALINDROME' : 'NOT_PALINDROME');\n}\n`,
    },
    solutionExplanation:
      'Encode adjacent runs in a single linear sweep, compare compressed length strictly against original length, and check alphanumeric characters from both ends inward.',
    referenceTimeComplexity: 'O(n)',
    referenceSpaceComplexity: 'O(n)',
  },

  'debug-rotated-array-search': {
    problemId: 'debug-rotated-array-search',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'Single element found',
        input: '1 42\n42',
        expectedOutput: '0',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'Empty array n = 0',
        input: '0 5',
        expectedOutput: '-1',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-3',
        label: 'Target not present',
        input: '5 3\n4 5 1 2 6',
        expectedOutput: '-1',
        isBoundary: false,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `import sys\n\ndef search_rotated(nums: list[int], target: int) -> int:\n    lo, hi = 0, len(nums) - 1\n    while lo <= hi:\n        mid = (lo + hi) // 2\n        if nums[mid] == target:\n            return mid\n        if nums[lo] <= nums[mid]:\n            if nums[lo] <= target < nums[mid]:\n                hi = mid - 1\n            else:\n                lo = mid + 1\n        else:\n            if nums[mid] < target <= nums[hi]:\n                lo = mid + 1\n            else:\n                hi = mid - 1\n    return -1\n\ndef solve():\n    data = list(map(int, sys.stdin.read().split()))\n    if len(data) < 2 or data[0] == 0:\n        print(-1)\n        return\n    n, target = data[0], data[1]\n    nums = data[2:2+n]\n    print(search_rotated(nums, target))\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nfunction searchRotated(nums, target) {\n  let lo = 0, hi = nums.length - 1;\n  while (lo <= hi) {\n    const mid = (lo + hi) >> 1;\n    if (nums[mid] === target) return mid;\n    if (nums[lo] <= nums[mid]) {\n      if (nums[lo] <= target && target < nums[mid]) hi = mid - 1;\n      else lo = mid + 1;\n    } else {\n      if (nums[mid] < target && target <= nums[hi]) lo = mid + 1;\n      else hi = mid - 1;\n    }\n  }\n  return -1;\n}\nconst tokens = fs.readFileSync(0, 'utf8').trim().split(/\\s+/);\nif (tokens.length < 2 || Number(tokens[0]) === 0) console.log(-1);\nelse { const n = Number(tokens[0]), t = Number(tokens[1]); console.log(searchRotated(tokens.slice(2, 2 + n).map(Number), t)); }\n`,
    },
    solutionExplanation:
      'Fix the loop condition to lo <= hi so 1-element intervals are inspected, and change nums[lo] < nums[mid] to nums[lo] <= nums[mid] so a 2-element interval treats [lo..lo] as sorted.',
    referenceTimeComplexity: 'O(log n)',
    referenceSpaceComplexity: 'O(1)',
  },

  'debug-coin-change-min': {
    problemId: 'debug-coin-change-min',
    hiddenTestCases: [
      {
        testCaseId: 'hid-1',
        label: 'Zero amount edge case',
        input: '1 0\n2',
        expectedOutput: '0',
        isBoundary: true,
        isHidden: true,
        orderMatters: true,
      },
      {
        testCaseId: 'hid-2',
        label: 'Greedy trap requires DP',
        input: '3 6\n1 3 4',
        expectedOutput: '2',
        isBoundary: false,
        isHidden: true,
        orderMatters: true,
      },
    ],
    referenceSolution: {
      python: `import sys\n\ndef coin_change(coins: list[int], amount: int) -> int:\n    INF = amount + 1\n    dp = [INF] * (amount + 1)\n    dp[0] = 0\n    for x in range(1, amount + 1):\n        for c in coins:\n            if x - c >= 0 and dp[x - c] + 1 < dp[x]:\n                dp[x] = dp[x - c] + 1\n    return -1 if dp[amount] > amount else dp[amount]\n\ndef solve():\n    d = list(map(int, sys.stdin.read().split()))\n    if len(d) < 2:\n        return\n    n, amount = d[0], d[1]\n    print(coin_change(d[2:2+n], amount))\n\nsolve()\n`,
      javascript: `'use strict';\nconst fs = require('fs');\nfunction coinChange(coins, amount) {\n  const INF = amount + 1;\n  const dp = new Array(amount + 1).fill(INF);\n  dp[0] = 0;\n  for (let x = 1; x <= amount; x++) {\n    for (const c of coins) if (x - c >= 0) dp[x] = Math.min(dp[x], dp[x - c] + 1);\n  }\n  return dp[amount] > amount ? -1 : dp[amount];\n}\nconst t = fs.readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number);\nconsole.log(coinChange(t.slice(2, 2 + t[0]), t[1]));\n`,
    },
    solutionExplanation:
      'Set INF = amount + 1 (since any valid coin set uses at most amount coins), initialize dp[0] = 0, and return -1 if dp[amount] remains > amount.',
    referenceTimeComplexity: 'O(amount * n)',
    referenceSpaceComplexity: 'O(amount)',
  },

  'sql-department-compensation-audit': {
    problemId: 'sql-department-compensation-audit',
    hiddenTestCases: [
      {
        testCaseId: 'hid-sql-1',
        label: 'Isolated department aggregation audit',
        input: 'employees table',
        expectedOutput:
          'department | headcount | avg_salary\nEngineering | 3 | 105000\nData | 2 | 92500',
        isBoundary: false,
        isHidden: true,
        orderMatters: true,
      },
    ],
    sqlSeedSql: `
      CREATE TABLE employees (
        emp_id INTEGER PRIMARY KEY,
        full_name TEXT NOT NULL,
        department TEXT NOT NULL,
        salary INTEGER NOT NULL,
        is_active INTEGER NOT NULL
      );
      INSERT INTO employees (emp_id, full_name, department, salary, is_active) VALUES
        (1, 'Aarav Mehta', 'Engineering', 110000, 1),
        (2, 'Diya Nair', 'Engineering', 95000, 1),
        (3, 'Kabir Rao', 'Engineering', 110000, 1),
        (4, 'Meera Iyer', 'Engineering', 65000, 1),
        (5, 'Rohan Das', 'Data', 90000, 1),
        (6, 'Ananya Sen', 'Data', 95000, 1),
        (7, 'Vikram Verma', 'Sales', 120000, 0),
        (8, 'Neha Kulkarni', 'Sales', 82000, 1);
    `,
    sqlReferenceQuery: `
      SELECT
        department,
        COUNT(*) AS headcount,
        ROUND(AVG(salary), 2) AS avg_salary
      FROM employees
      WHERE is_active = 1 AND salary >= 70000
      GROUP BY department
      HAVING COUNT(*) >= 2
      ORDER BY avg_salary DESC, department ASC;
    `,
    sqlOrderMatters: true,
    referenceSolution: {
      sql: `SELECT\n  department,\n  COUNT(*) AS headcount,\n  ROUND(AVG(salary), 2) AS avg_salary\nFROM employees\nWHERE is_active = 1 AND salary >= 70000\nGROUP BY department\nHAVING COUNT(*) >= 2\nORDER BY avg_salary DESC, department ASC;\n`,
    },
    solutionExplanation:
      'Filter rows early with WHERE is_active = 1 AND salary >= 70000, aggregate via GROUP BY department, enforce HAVING COUNT(*) >= 2, and sort deterministically.',
    referenceTimeComplexity: 'O(n log n)',
    referenceSpaceComplexity: 'O(groups)',
  },

  'sql-customer-orders-join-spend': {
    problemId: 'sql-customer-orders-join-spend',
    hiddenTestCases: [
      {
        testCaseId: 'hid-sql-1',
        label: 'Join + scalar subquery average threshold',
        input: 'customers + orders tables',
        expectedOutput:
          'customer_name | city | order_count | total_spent\nPriya Sharma | Bengaluru | 2 | 1800\nArjun Verma | Hyderabad | 2 | 1500',
        isBoundary: false,
        isHidden: true,
        orderMatters: true,
      },
    ],
    sqlSeedSql: `
      CREATE TABLE customers (
        customer_id INTEGER PRIMARY KEY,
        customer_name TEXT NOT NULL,
        city TEXT NOT NULL
      );
      CREATE TABLE orders (
        order_id INTEGER PRIMARY KEY,
        customer_id INTEGER NOT NULL,
        amount INTEGER NOT NULL,
        status TEXT NOT NULL
      );
      INSERT INTO customers (customer_id, customer_name, city) VALUES
        (1, 'Priya Sharma', 'Bengaluru'),
        (2, 'Arjun Verma', 'Hyderabad'),
        (3, 'Sneha Patel', 'Pune'),
        (4, 'Karan Joshi', 'Chennai');
      INSERT INTO orders (order_id, customer_id, amount, status) VALUES
        (101, 1, 1200, 'completed'),
        (102, 1, 600, 'completed'),
        (103, 2, 900, 'completed'),
        (104, 2, 600, 'completed'),
        (105, 3, 500, 'completed'),
        (106, 3, 2000, 'cancelled'),
        (107, 4, 400, 'completed');
    `,
    sqlReferenceQuery: `
      WITH customer_totals AS (
        SELECT
          c.customer_id,
          c.customer_name,
          c.city,
          COUNT(o.order_id) AS order_count,
          SUM(o.amount) AS total_spent
        FROM customers c
        JOIN orders o ON o.customer_id = c.customer_id
        WHERE o.status = 'completed'
        GROUP BY c.customer_id, c.customer_name, c.city
      )
      SELECT customer_name, city, order_count, total_spent
      FROM customer_totals
      WHERE total_spent > (SELECT AVG(total_spent) FROM customer_totals)
      ORDER BY total_spent DESC, customer_name ASC;
    `,
    sqlOrderMatters: true,
    referenceSolution: {
      sql: `WITH customer_totals AS (\n  SELECT\n    c.customer_id,\n    c.customer_name,\n    c.city,\n    COUNT(o.order_id) AS order_count,\n    SUM(o.amount) AS total_spent\n  FROM customers c\n  JOIN orders o ON o.customer_id = c.customer_id\n  WHERE o.status = 'completed'\n  GROUP BY c.customer_id, c.customer_name, c.city\n)\nSELECT customer_name, city, order_count, total_spent\nFROM customer_totals\nWHERE total_spent > (SELECT AVG(total_spent) FROM customer_totals)\nORDER BY total_spent DESC, customer_name ASC;\n`,
    },
    solutionExplanation:
      'Compute per-customer completed spend once in a CTE, then filter rows strictly above the CTE mean total_spent.',
    referenceTimeComplexity: 'O(n log n)',
    referenceSpaceComplexity: 'O(customers)',
  },

  'sql-window-top-salaries-by-team': {
    problemId: 'sql-window-top-salaries-by-team',
    hiddenTestCases: [
      {
        testCaseId: 'hid-sql-1',
        label: 'Window function tie-handling test',
        input: 'candidates table',
        expectedOutput:
          'team | candidate_name | score | team_rank\nBackend | Dev | 98 | 1\nBackend | Aria | 94 | 2\nBackend | Sam | 94 | 2\nFrontend | Tara | 96 | 1\nFrontend | Neil | 90 | 2',
        isBoundary: false,
        isHidden: true,
        orderMatters: true,
      },
    ],
    sqlSeedSql: `
      CREATE TABLE candidates (
        candidate_id INTEGER PRIMARY KEY,
        candidate_name TEXT NOT NULL,
        team TEXT NOT NULL,
        score INTEGER NOT NULL
      );
      INSERT INTO candidates (candidate_id, candidate_name, team, score) VALUES
        (1, 'Dev', 'Backend', 98),
        (2, 'Aria', 'Backend', 94),
        (3, 'Sam', 'Backend', 94),
        (4, 'Riya', 'Backend', 85),
        (5, 'Tara', 'Frontend', 96),
        (6, 'Neil', 'Frontend', 90),
        (7, 'Zoya', 'Frontend', 82);
    `,
    sqlReferenceQuery: `
      WITH ranked_candidates AS (
        SELECT
          team,
          candidate_name,
          score,
          DENSE_RANK() OVER (PARTITION BY team ORDER BY score DESC) AS team_rank
        FROM candidates
      )
      SELECT team, candidate_name, score, team_rank
      FROM ranked_candidates
      WHERE team_rank <= 2
      ORDER BY team ASC, team_rank ASC, candidate_name ASC;
    `,
    sqlOrderMatters: true,
    referenceSolution: {
      sql: `WITH ranked_candidates AS (\n  SELECT\n    team,\n    candidate_name,\n    score,\n    DENSE_RANK() OVER (PARTITION BY team ORDER BY score DESC) AS team_rank\n  FROM candidates\n)\nSELECT team, candidate_name, score, team_rank\nFROM ranked_candidates\nWHERE team_rank <= 2\nORDER BY team ASC, team_rank ASC, candidate_name ASC;\n`,
    },
    solutionExplanation:
      'Compute DENSE_RANK() inside a CTE partitioned by team and ordered descending by score, then filter team_rank <= 2 in the outer query.',
    referenceTimeComplexity: 'O(n log n)',
    referenceSpaceComplexity: 'O(n)',
  },
};

export const CURATED_CODING_PROBLEM_SECRETS: Record<string, CodingProblemSecret> =
  Object.fromEntries(
    Object.entries(RAW_CURATED_CODING_PROBLEM_SECRETS).map(([id, secret]) => [
      id,
      CodingProblemSecretSchema.parse(secret),
    ]),
  );
