import type { Contest, Problem, TestCase } from '../types/judge.ts';

export interface SeedProblemBundle {
  problem: Omit<Problem, 'authorId' | 'createdAt' | 'updatedAt'>;
  testCases: TestCase[];
}

export const SEED_PROBLEMS: SeedProblemBundle[] = [
  {
    problem: {
      id: 'tt-01-tong-hai-so',
      slug: 'tong-hai-so',
      title: 'Tổng Hai Số Nguyên',
      difficulty: 'easy',
      tags: ['Nhập xuất', 'Cơ bản'],
      timeLimitMs: 1000,
      memoryLimitMb: 128,
      scoringMode: 'all_or_nothing',
      maxScore: 100,
      testCaseCount: 5,
      isPublished: true,
      statementMd: `Cho hai số nguyên $a$ và $b$. Hãy tính và in ra tổng $a + b$.

## Dữ liệu vào (Input)
Một dòng duy nhất chứa hai số nguyên $a, b$ cách nhau bởi dấu cách ($-10^{12} \\le a, b \\le 10^{12}$).

## Dữ liệu ra (Output)
Một số nguyên duy nhất là kết quả của $a + b$.

## Lưu ý
Python hỗ trợ số nguyên độ lớn tùy ý, bạn chỉ cần đọc dữ liệu từ \`input()\` và tách bằng \`split()\`.`,
      sampleCases: [
        { input: '3 5', output: '8', explanation: '3 + 5 = 8' },
        { input: '-10 25', output: '15' },
      ],
      starterCode: `a, b = map(int, input().split())
print(a + b)
`,
    },
    testCases: [
      { ordinal: 1, input: '3 5\n', expectedOutput: '8\n', weight: 20, isSample: true },
      { ordinal: 2, input: '-10 25\n', expectedOutput: '15\n', weight: 20, isSample: true },
      { ordinal: 3, input: '0 0\n', expectedOutput: '0\n', weight: 20, isSample: false },
      { ordinal: 4, input: '999999999999 1\n', expectedOutput: '1000000000000\n', weight: 20, isSample: false },
      { ordinal: 5, input: '-500000000000 -750000000000\n', expectedOutput: '-1250000000000\n', weight: 20, isSample: false },
    ],
  },
  {
    problem: {
      id: 'tt-02-so-nguyen-to',
      slug: 'kiem-tra-so-nguyen-to',
      title: 'Kiểm Tra Số Nguyên Tố',
      difficulty: 'easy',
      tags: ['Số học', 'Vòng lặp'],
      timeLimitMs: 1000,
      memoryLimitMb: 128,
      scoringMode: 'all_or_nothing',
      maxScore: 100,
      testCaseCount: 6,
      isPublished: true,
      statementMd: `Cho $T$ truy vấn, mỗi truy vấn gồm một số nguyên dương $n$. Với mỗi truy vấn, hãy kiểm tra xem $n$ có phải là **số nguyên tố** hay không.

Một số nguyên dương $n \\ge 2$ là số nguyên tố nếu nó chỉ chia hết cho $1$ và chính nó.

## Dữ liệu vào (Input)
- Dòng đầu tiên chứa số nguyên $T$ ($1 \\le T \\le 1000$).
- $T$ dòng tiếp theo, mỗi dòng chứa một số nguyên $n$ ($1 \\le n \\le 10^{10}$).

## Dữ liệu ra (Output)
Với mỗi truy vấn, in ra \`YES\` nếu $n$ là số nguyên tố, ngược lại in ra \`NO\`.`,
      sampleCases: [
        {
          input: '4\n1\n2\n17\n21',
          output: 'NO\nYES\nYES\nNO',
          explanation: '1 không phải số nguyên tố; 2 và 17 là số nguyên tố; 21 = 3 × 7.',
        },
      ],
      starterCode: `import sys

def is_prime(n: int) -> bool:
    if n < 2:
        return False
    # Viết lời giải của bạn tại đây
    return False

data = sys.stdin.read().split()
if data:
    t = int(data[0])
    out = []
    for i in range(1, t + 1):
        out.append("YES" if is_prime(int(data[i])) else "NO")
    print("\\n".join(out))
`,
    },
    testCases: [
      { ordinal: 1, input: '4\n1\n2\n17\n21\n', expectedOutput: 'NO\nYES\nYES\nNO\n', weight: 15, isSample: true },
      { ordinal: 2, input: '5\n3\n4\n9\n25\n29\n', expectedOutput: 'YES\nNO\nNO\nNO\nYES\n', weight: 15, isSample: false },
      { ordinal: 3, input: '3\n999983\n999984\n1000003\n', expectedOutput: 'YES\nNO\nYES\n', weight: 20, isSample: false },
      { ordinal: 4, input: '2\n1000000007\n1000000008\n', expectedOutput: 'YES\nNO\n', weight: 20, isSample: false },
      { ordinal: 5, input: '3\n9999999967\n9999999969\n9999999999\n', expectedOutput: 'YES\nNO\nNO\n', weight: 15, isSample: false },
      { ordinal: 6, input: '4\n97\n121\n169\n7919\n', expectedOutput: 'YES\nNO\nNO\nYES\n', weight: 15, isSample: false },
    ],
  },
  {
    problem: {
      id: 'tt-03-day-con-tong-lon-nhat',
      slug: 'day-con-tong-lon-nhat',
      title: 'Dãy Con Liên Tiếp Tổng Lớn Nhất',
      difficulty: 'medium',
      tags: ['Quy hoạch động', 'Mảng'],
      timeLimitMs: 1500,
      memoryLimitMb: 256,
      scoringMode: 'weighted',
      maxScore: 100,
      testCaseCount: 5,
      isPublished: true,
      statementMd: `Cho một mảng gồm $N$ số nguyên $a_1, a_2, \\dots, a_N$. Hãy tìm tổng lớn nhất của một **dãy con liên tiếp khác rỗng** trong mảng.

$$\\max_{1 \\le l \\le r \\le N} \\sum_{i=l}^{r} a_i$$

## Dữ liệu vào (Input)
- Dòng 1: Số nguyên dương $N$ ($1 \\le N \\le 2 \\cdot 10^5$).
- Dòng 2: $N$ số nguyên $a_i$ ($-10^9 \\le a_i \\le 10^9$).

## Dữ liệu ra (Output)
Một số nguyên duy nhất là tổng lớn nhất tìm được.

## Thang điểm
Bài chấm theo trọng số từng test case (Subtask 1: $N \\le 1000$ — 40 điểm; Subtask 2: $N \\le 2 \\cdot 10^5$ — 60 điểm).`,
      sampleCases: [
        {
          input: '8\n-2 1 -3 4 -1 2 1 -5',
          output: '6',
          explanation: 'Dãy con [4, -1, 2, 1] có tổng lớn nhất bằng 6.',
        },
        {
          input: '3\n-5 -2 -9',
          output: '-2',
          explanation: 'Phải chọn ít nhất 1 phần tử, chọn [-2].',
        },
      ],
      starterCode: `import sys

def solve():
    data = list(map(int, sys.stdin.read().split()))
    if not data:
        return
    n = data[0]
    arr = data[1:1 + n]
    # Gợi ý: Thuật toán Kadane O(N)
    best = cur = arr[0]
    for x in arr[1:]:
        cur = max(x, cur + x)
        best = max(best, cur)
    print(best)

solve()
`,
    },
    testCases: [
      { ordinal: 1, input: '8\n-2 1 -3 4 -1 2 1 -5\n', expectedOutput: '6\n', weight: 20, isSample: true },
      { ordinal: 2, input: '3\n-5 -2 -9\n', expectedOutput: '-2\n', weight: 20, isSample: true },
      { ordinal: 3, input: '1\n42\n', expectedOutput: '42\n', weight: 15, isSample: false },
      { ordinal: 4, input: '10\n5 -2 3 4 -10 8 9 -1 4 -20\n', expectedOutput: '20\n', weight: 20, isSample: false },
      { ordinal: 5, input: '6\n1000000000 1000000000 -500000000 1000000000 1000000000 -1000000000\n', expectedOutput: '3500000000\n', weight: 25, isSample: false },
    ],
  },
  {
    problem: {
      id: 'tt-04-dem-cap-hai-tong',
      slug: 'dem-cap-tong-bang-k',
      title: 'Đếm Cặp Có Tổng Bằng K',
      difficulty: 'medium',
      tags: ['Bảng băm', 'Tìm kiếm'],
      timeLimitMs: 1500,
      memoryLimitMb: 256,
      scoringMode: 'weighted',
      maxScore: 100,
      testCaseCount: 5,
      isPublished: true,
      statementMd: `Cho mảng gồm $N$ số nguyên $a_1, a_2, \\dots, a_N$ và một số nguyên $K$. Hãy đếm số cặp chỉ số $(i, j)$ sao cho $1 \\le i < j \\le N$ và:

$$a_i + a_j = K$$

## Dữ liệu vào (Input)
- Dòng 1: Hai số nguyên $N, K$ ($1 \\le N \\le 2 \\cdot 10^5, |K| \\le 10^9$).
- Dòng 2: $N$ số nguyên $a_i$ ($|a_i| \\le 10^9$).

## Dữ liệu ra (Output)
Một số nguyên duy nhất là số cặp thỏa mãn.`,
      sampleCases: [
        {
          input: '5 6\n1 5 7 -1 5',
          output: '3',
          explanation: 'Các cặp là (1, 5) ở vị trí (1,2), (1, 5) ở vị trí (1,5) và (7, -1).',
        },
      ],
      starterCode: `import sys
from collections import Counter

def solve():
    data = list(map(int, sys.stdin.read().split()))
    if not data:
        return
    n, k = data[0], data[1]
    arr = data[2:2 + n]
    # Sử dụng từ điển đếm tần suất để đạt O(N)
    seen = Counter()
    ans = 0
    for x in arr:
        ans += seen[k - x]
        seen[x] += 1
    print(ans)

solve()
`,
    },
    testCases: [
      { ordinal: 1, input: '5 6\n1 5 7 -1 5\n', expectedOutput: '3\n', weight: 20, isSample: true },
      { ordinal: 2, input: '4 4\n2 2 2 2\n', expectedOutput: '6\n', weight: 20, isSample: false },
      { ordinal: 3, input: '5 100\n1 2 3 4 5\n', expectedOutput: '0\n', weight: 20, isSample: false },
      { ordinal: 4, input: '6 0\n-3 3 -3 3 0 0\n', expectedOutput: '5\n', weight: 20, isSample: false },
      { ordinal: 5, input: '7 10\n5 5 5 1 9 2 8\n', expectedOutput: '5\n', weight: 20, isSample: false },
    ],
  },
  {
    problem: {
      id: 'tt-05-me-cung-bfs',
      slug: 'duong-di-ngan-nhat-me-cung',
      title: 'Đường Đi Ngắn Nhất Trong Mê Cung',
      difficulty: 'hard',
      tags: ['Đồ thị', 'BFS'],
      timeLimitMs: 2000,
      memoryLimitMb: 256,
      scoringMode: 'weighted',
      maxScore: 100,
      testCaseCount: 5,
      isPublished: true,
      statementMd: `Một robot của CLB TechTonic di chuyển trên bản đồ lưới kích thước $R \\times C$. Mỗi ô là một trong các ký tự:
- \`.\`: ô trống có thể đi qua
- \`#\`: tường chắn không thể đi qua
- \`S\`: vị trí xuất phát
- \`E\`: vị trí đích đến

Mỗi bước robot đi sang 4 ô kề cạnh (trên, dưới, trái, phải). Hãy tìm số bước **ít nhất** để đi từ \`S\` đến \`E\`, hoặc in \`-1\` nếu không thể tới đích.

## Dữ liệu vào (Input)
- Dòng 1: Hai số nguyên $R, C$ ($2 \\le R, C \\le 500$).
- $R$ dòng tiếp theo, mỗi dòng là một xâu độ dài $C$.

## Dữ liệu ra (Output)
Một số nguyên duy nhất là số bước ngắn nhất, hoặc \`-1\`.`,
      sampleCases: [
        {
          input: '4 5\nS.#..\n..#..\n.#..#\n....E',
          output: '7',
          explanation: 'Đường đi ngắn nhất từ (0,0) tới (3,4) mất 7 bước.',
        },
      ],
      starterCode: `import sys
from collections import deque

def solve():
    lines = sys.stdin.read().splitlines()
    if not lines:
        return
    r, c = map(int, lines[0].split())
    grid = lines[1:1 + r]
    # Cài đặt BFS từ ô S đến ô E
    sr = sc = er = ec = -1
    for i in range(r):
        for j in range(c):
            if grid[i][j] == 'S':
                sr, sc = i, j
            elif grid[i][j] == 'E':
                er, ec = i, j
    dist = [[-1] * c for _ in range(r)]
    dist[sr][sc] = 0
    q = deque([(sr, sc)])
    while q:
        x, y = q.popleft()
        if (x, y) == (er, ec):
            print(dist[x][y])
            return
        for dx, dy in ((1,0), (-1,0), (0,1), (0,-1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < r and 0 <= ny < c and grid[nx][ny] != '#' and dist[nx][ny] == -1:
                dist[nx][ny] = dist[x][y] + 1
                q.append((nx, ny))
    print(-1)

solve()
`,
    },
    testCases: [
      { ordinal: 1, input: '4 5\nS.#..\n..#..\n.#..#\n....E\n', expectedOutput: '7\n', weight: 20, isSample: true },
      { ordinal: 2, input: '3 3\nS#.\n##.\n..E\n', expectedOutput: '-1\n', weight: 20, isSample: false },
      { ordinal: 3, input: '2 2\nSE\n..\n', expectedOutput: '1\n', weight: 15, isSample: false },
      { ordinal: 4, input: '5 5\nS....\n####.\n....#\n.####\n....E\n', expectedOutput: '-1\n', weight: 20, isSample: false },
      { ordinal: 5, input: '5 5\nS....\n####.\n.....\n.####\n....E\n', expectedOutput: '16\n', weight: 25, isSample: false },
    ],
  },
  {
    problem: {
      id: 'tt-06-cai-tui-01',
      slug: 'bai-toan-cai-tui-01',
      title: 'Bài Toán Cái Túi 0/1 (Knapsack)',
      difficulty: 'hard',
      tags: ['Quy hoạch động', 'Tối ưu'],
      timeLimitMs: 2000,
      memoryLimitMb: 256,
      scoringMode: 'weighted',
      maxScore: 100,
      testCaseCount: 5,
      isPublished: true,
      statementMd: `Có $N$ món đồ linh kiện điện tử, món thứ $i$ có trọng lượng $w_i$ và giá trị $v_i$. Bạn có một chiếc balo chịu được tải trọng tối đa $W$.

Mỗi món đồ chỉ được chọn **nhiều nhất một lần**. Hãy tìm tổng giá trị lớn nhất có thể mang theo mà tổng trọng lượng không vượt quá $W$.

## Dữ liệu vào (Input)
- Dòng 1: Hai số nguyên $N, W$ ($1 \\le N \\le 200, 1 \\le W \\le 20000$).
- $N$ dòng tiếp theo, mỗi dòng chứa hai số nguyên $w_i, v_i$ ($1 \\le w_i \\le W, 1 \\le v_i \\le 10^9$).

## Dữ liệu ra (Output)
Một số nguyên duy nhất là tổng giá trị lớn nhất đạt được.`,
      sampleCases: [
        {
          input: '3 8\n3 30\n4 50\n5 60',
          output: '90',
          explanation: 'Chọn món 1 (w=3, v=30) và món 3 (w=5, v=60) cho tổng trọng lượng 8 và giá trị 90.',
        },
      ],
      starterCode: `import sys

def solve():
    data = list(map(int, sys.stdin.read().split()))
    if not data:
        return
    n, cap = data[0], data[1]
    dp = [0] * (cap + 1)
    idx = 2
    for _ in range(n):
        w, v = data[idx], data[idx + 1]
        idx += 2
        for c in range(cap, w - 1, -1):
            val = dp[c - w] + v
            if val > dp[c]:
                dp[c] = val
    print(dp[cap])

solve()
`,
    },
    testCases: [
      { ordinal: 1, input: '3 8\n3 30\n4 50\n5 60\n', expectedOutput: '90\n', weight: 20, isSample: true },
      { ordinal: 2, input: '4 5\n2 3\n3 4\n4 5\n5 6\n', expectedOutput: '7\n', weight: 20, isSample: false },
      { ordinal: 3, input: '1 10\n10 500\n', expectedOutput: '500\n', weight: 15, isSample: false },
      { ordinal: 4, input: '5 15\n6 5\n5 6\n6 4\n6 6\n3 5\n', expectedOutput: '17\n', weight: 20, isSample: false },
      { ordinal: 5, input: '6 20\n4 10\n5 12\n3 7\n7 18\n6 15\n8 22\n', expectedOutput: '52\n', weight: 25, isSample: false },
    ],
  },
  // === BỘ 5 BÀI ÔN TẬP CUỐI KHÓA ===
  {
    problem: {
      id: 'tt-ot-01-phan-loai-chuoi',
      slug: 'on-tap-phan-loai-chuoi',
      title: 'Bài 1: Phân Loại Chuỗi Chữ Cái Và Chữ Số',
      difficulty: 'easy',
      tags: ['Ôn tập cuối khóa', 'Chuỗi', 'Danh sách'],
      timeLimitMs: 1000,
      memoryLimitMb: 128,
      scoringMode: 'weighted',
      maxScore: 100,
      testCaseCount: 8,
      isPublished: true,
      statementMd: `Viết chương trình Python thực hiện các yêu cầu sau:

- Cho phép người dùng nhập liên tục các chuỗi dữ liệu và lưu vào danh sách \`L\`.
- Quá trình nhập kết thúc khi người dùng nhấn Enter mà không nhập dữ liệu (dòng trống).
- Tạo hai danh sách:
  - \`L1\`: Lưu các chuỗi **chỉ chứa chữ cái**.
  - \`L2\`: Lưu các chuỗi **chỉ chứa chữ số**.
- Duyệt danh sách \`L\` để phân loại dữ liệu vào hai danh sách tương ứng.
- In ra màn hình danh sách \`L1\` và \`L2\` trên hai dòng liên tiếp.

## Dữ liệu vào (Input)
Gồm nhiều dòng, mỗi dòng là một chuỗi dữ liệu. Kết thúc bởi một dòng trống (Enter).

## Dữ liệu ra (Output)
- Dòng 1: Danh sách \`L1\` (dùng \`print(L1)\`).
- Dòng 2: Danh sách \`L2\` (dùng \`print(L2)\`).`,
      sampleCases: [
        {
          input: 'Hello\n123\nPython\n456\nabc123\n',
          output: "['Hello', 'Python']\n['123', '456']",
          explanation: 'Chuỗi "abc123" chứa cả chữ cái và chữ số nên không thuộc L1 hay L2.',
        },
      ],
      starterCode: `L = []
while True:
    try:
        s = input()
    except EOFError:
        break
    if s == "":
        break
    L.append(s)

L1 = []
L2 = []
# Duyệt L để phân loại vào L1 (chỉ chữ cái) và L2 (chỉ chữ số)

print(L1)
print(L2)
`,
    },
    testCases: [
      {
        ordinal: 1,
        input: 'Hello\n123\nPython\n456\nabc123\n\n',
        expectedOutput: "['Hello', 'Python']\n['123', '456']\n",
        weight: 10,
        isSample: true,
      },
      {
        ordinal: 2,
        input: 'Tech\nTonic\n2026\nA1B2\n99\n\n',
        expectedOutput: "['Tech', 'Tonic']\n['2026', '99']\n",
        weight: 10,
        isSample: false,
      },
      {
        ordinal: 3,
        input: '10\n20\n30\n\n',
        expectedOutput: "[]\n['10', '20', '30']\n",
        weight: 10,
        isSample: false,
      },
      {
        ordinal: 4,
        input: 'alpha\nbeta\ngamma\n\n',
        expectedOutput: "['alpha', 'beta', 'gamma']\n[]\n",
        weight: 10,
        isSample: false,
      },
      {
        ordinal: 5,
        input: 'a1\nb2\n!@#\n\n',
        expectedOutput: '[]\n[]\n',
        weight: 15,
        isSample: false,
      },
      {
        ordinal: 6,
        input: '\n',
        expectedOutput: '[]\n[]\n',
        weight: 15,
        isSample: false,
      },
      {
        ordinal: 7,
        input: '0\n007\nCode\nAI\nhello world\n-15\n3.14\n\n',
        expectedOutput: "['Code', 'AI']\n['0', '007']\n",
        weight: 15,
        isSample: false,
      },
      {
        ordinal: 8,
        input: 'Python\nJava\nC++\n1000\n987654\nTechTonic\n2025_\n\n',
        expectedOutput: "['Python', 'Java', 'TechTonic']\n['1000', '987654']\n",
        weight: 15,
        isSample: false,
      },
    ],
  },
  {
    problem: {
      id: 'tt-ot-02-chi-so-bmi',
      slug: 'on-tap-chi-so-bmi',
      title: 'Bài 2: Tính Chỉ Số BMI',
      difficulty: 'easy',
      tags: ['Ôn tập cuối khóa', 'Rẽ nhánh', 'Số học'],
      timeLimitMs: 1000,
      memoryLimitMb: 128,
      scoringMode: 'weighted',
      maxScore: 100,
      testCaseCount: 8,
      isPublished: true,
      statementMd: `Nhập vào cân nặng và chiều cao. Tính chỉ số **BMI** và đưa ra kết quả tình trạng của chỉ số BMI theo công thức:

$$\\text{BMI} = \\frac{\\text{cân nặng}}{\\text{chiều cao}^2}$$

Quy tắc phân loại:
- Nếu $\\text{BMI} < 18.5$: in ra \`Gay\`
- Nếu $\\text{BMI} \\le 24.9$: in ra \`Binh thuong\`
- Nếu $\\text{BMI} \\le 29.9$: in ra \`Hoi thua can\`
- Ngược lại: in ra \`Beo phi\`

## Dữ liệu vào (Input)
Gồm 2 dòng chứa hai số thực (theo đúng thứ tự các test mẫu):
- Dòng 1: Cân nặng (kg).
- Dòng 2: Chiều cao (m).

## Dữ liệu ra (Output)
Một dòng duy nhất là chuỗi tình trạng BMI (\`Gay\`, \`Binh thuong\`, \`Hoi thua can\`, hoặc \`Beo phi\`).`,
      sampleCases: [
        { input: '49\n1.65', output: 'Gay', explanation: 'BMI = 49 / 1.65² ≈ 18.00 < 18.5' },
        { input: '80\n1.5', output: 'Beo phi', explanation: 'BMI = 80 / 1.5² ≈ 35.56 > 29.9' },
      ],
      starterCode: `weight = float(input())
height = float(input())

bmi = weight / (height ** 2)
# Phân loại tình trạng BMI và in kết quả
`,
    },
    testCases: [
      { ordinal: 1, input: '49\n1.65\n', expectedOutput: 'Gay\n', weight: 10, isSample: true },
      { ordinal: 2, input: '80\n1.5\n', expectedOutput: 'Beo phi\n', weight: 10, isSample: true },
      { ordinal: 3, input: '60\n1.7\n', expectedOutput: 'Binh thuong\n', weight: 10, isSample: false },
      { ordinal: 4, input: '75\n1.65\n', expectedOutput: 'Hoi thua can\n', weight: 10, isSample: false },
      { ordinal: 5, input: '68\n1.68\n', expectedOutput: 'Binh thuong\n', weight: 15, isSample: false },
      { ordinal: 6, input: '45\n1.60\n', expectedOutput: 'Gay\n', weight: 15, isSample: false },
      { ordinal: 7, input: '85\n1.70\n', expectedOutput: 'Hoi thua can\n', weight: 15, isSample: false },
      { ordinal: 8, input: '95\n1.75\n', expectedOutput: 'Beo phi\n', weight: 15, isSample: false },
    ],
  },
  {
    problem: {
      id: 'tt-ot-03-dem-nguyen-am',
      slug: 'on-tap-dem-nguyen-am',
      title: 'Bài 3: Đếm Số Lần Xuất Hiện Của Từng Nguyên Âm',
      difficulty: 'easy',
      tags: ['Ôn tập cuối khóa', 'Chuỗi', 'Vòng lặp'],
      timeLimitMs: 1000,
      memoryLimitMb: 128,
      scoringMode: 'weighted',
      maxScore: 100,
      testCaseCount: 8,
      isPublished: true,
      statementMd: `Viết chương trình Python thực hiện các yêu cầu sau:

- Nhập vào một chuỗi ký tự từ bàn phím.
- Chuyển toàn bộ chuỗi về chữ thường để việc kiểm tra không phân biệt chữ hoa và chữ thường.
- Sử dụng vòng lặp để duyệt từng ký tự trong chuỗi.
- Đếm số lần xuất hiện của từng nguyên âm: \`a\`, \`e\`, \`i\`, \`o\`, \`u\`.
- In ra màn hình số lần xuất hiện của từng nguyên âm theo đúng thứ tự: \`a\`, \`e\`, \`i\`, \`o\`, \`u\` (mỗi số trên một dòng).

## Dữ liệu vào (Input)
Một dòng duy nhất chứa chuỗi ký tự.

## Dữ liệu ra (Output)
5 dòng tương ứng với số lần xuất hiện của \`a\`, \`e\`, \`i\`, \`o\`, \`u\`.`,
      sampleCases: [
        {
          input: 'Education',
          output: '1\n1\n1\n1\n1',
          explanation: 'Chuỗi "education" có mỗi nguyên âm a, e, i, o, u xuất hiện đúng 1 lần.',
        },
      ],
      starterCode: `s = input().lower()
vowels = ['a', 'e', 'i', 'o', 'u']
# Đếm và in số lần xuất hiện của từng nguyên âm trên từng dòng
`,
    },
    testCases: [
      { ordinal: 1, input: 'Education\n', expectedOutput: '1\n1\n1\n1\n1\n', weight: 10, isSample: true },
      { ordinal: 2, input: 'TECH TONIC\n', expectedOutput: '0\n1\n1\n1\n0\n', weight: 10, isSample: false },
      { ordinal: 3, input: 'Programming in Python\n', expectedOutput: '1\n0\n2\n2\n0\n', weight: 10, isSample: false },
      { ordinal: 4, input: 'AEIOU aeiou\n', expectedOutput: '2\n2\n2\n2\n2\n', weight: 10, isSample: false },
      { ordinal: 5, input: 'Rhythm Sky 123\n', expectedOutput: '0\n0\n0\n0\n0\n', weight: 15, isSample: false },
      { ordinal: 6, input: 'aaaaa\n', expectedOutput: '5\n0\n0\n0\n0\n', weight: 15, isSample: false },
      { ordinal: 7, input: 'Queueing Sequoia\n', expectedOutput: '1\n3\n2\n1\n3\n', weight: 15, isSample: false },
      { ordinal: 8, input: 'Hello World! Welcome to Python 3.11\n', expectedOutput: '0\n3\n0\n5\n0\n', weight: 15, isSample: false },
    ],
  },
  {
    problem: {
      id: 'tt-ot-04-cap-nhat-dictionary',
      slug: 'on-tap-cap-nhat-dictionary',
      title: 'Bài 4: Quản Lý & Cập Nhật Dictionary Số Tiền',
      difficulty: 'medium',
      tags: ['Ôn tập cuối khóa', 'Dictionary', 'Cơ bản'],
      timeLimitMs: 1000,
      memoryLimitMb: 128,
      scoringMode: 'weighted',
      maxScore: 100,
      testCaseCount: 8,
      isPublished: true,
      statementMd: `Viết chương trình Python thực hiện các yêu cầu sau:

- Tạo một Dictionary rỗng \`D\` để lưu tên và số tiền tương ứng.
- Cho phép người dùng nhập nhiều lần thông tin gồm **tên** và **số tiền**, mỗi thông tin nằm trên một dòng và cách nhau bởi dấu cách.
- Quá trình nhập kết thúc khi người dùng nhấn Enter mà không nhập dữ liệu (dòng trống).
- Lưu thông tin vào Dictionary với:
  - \`Key\` là tên.
  - \`Value\` là số tiền (kiểu số nguyên \`int\`).
- Tiếp tục nhập một dòng thông tin bổ sung gồm **tên** và **số tiền**.
- Nếu tên được nhập đã tồn tại trong Dictionary \`D\`, cộng số tiền bổ sung vào số tiền hiện có (nếu chưa tồn tại thì giữ nguyên \`D\`).
- Cuối cùng, in Dictionary \`D\` sau khi cập nhật (\`print(D)\`).

## Dữ liệu vào (Input)
- Các dòng đầu: mỗi dòng gồm \`<tên> <số_tiền>\`, kết thúc bằng 1 dòng trống.
- Dòng cuối: thông tin bổ sung \`<tên> <số_tiền>\`.

## Dữ liệu ra (Output)
In Dictionary \`D\` bằng lệnh \`print(D)\`.`,
      sampleCases: [
        {
          input: 'An 100\nBinh 200\nChi 150\n\nAn 50',
          output: "{'An': 150, 'Binh': 200, 'Chi': 150}",
          explanation: 'Tên "An" đã có trong D nên cộng thêm 50 thành 150.',
        },
      ],
      starterCode: `D = {}
while True:
    line = input().strip()
    if line == "":
        break
    name, amount = line.split()
    D[name] = int(amount)

extra = input().strip().split()
if len(extra) == 2:
    extra_name, extra_amount = extra[0], int(extra[1])
    # Nếu extra_name đã tồn tại trong D thì cộng thêm extra_amount

print(D)
`,
    },
    testCases: [
      {
        ordinal: 1,
        input: 'An 100\nBinh 200\nChi 150\n\nAn 50\n',
        expectedOutput: "{'An': 150, 'Binh': 200, 'Chi': 150}\n",
        weight: 10,
        isSample: true,
      },
      {
        ordinal: 2,
        input: 'Minh 500\nLan 300\n\nLan 200\n',
        expectedOutput: "{'Minh': 500, 'Lan': 500}\n",
        weight: 10,
        isSample: false,
      },
      {
        ordinal: 3,
        input: 'Nam 1000\nHoa 250\nTuan 750\n\nTuan 250\n',
        expectedOutput: "{'Nam': 1000, 'Hoa': 250, 'Tuan': 1000}\n",
        weight: 10,
        isSample: false,
      },
      {
        ordinal: 4,
        input: 'An 100\nBinh 200\n\nDung 50\n',
        expectedOutput: "{'An': 100, 'Binh': 200}\n",
        weight: 15,
        isSample: false,
      },
      {
        ordinal: 5,
        input: 'Linh 0\nKhoa 450\n\nLinh 120\n',
        expectedOutput: "{'Linh': 120, 'Khoa': 450}\n",
        weight: 10,
        isSample: false,
      },
      {
        ordinal: 6,
        input: 'Huy 50000\n\nHuy 25000\n',
        expectedOutput: "{'Huy': 75000}\n",
        weight: 15,
        isSample: false,
      },
      {
        ordinal: 7,
        input: '\nAn 100\n',
        expectedOutput: '{}\n',
        weight: 15,
        isSample: false,
      },
      {
        ordinal: 8,
        input: 'Duc 100\nMai 200\nKhanh 300\nVy 400\n\nMai 0\n',
        expectedOutput: "{'Duc': 100, 'Mai': 200, 'Khanh': 300, 'Vy': 400}\n",
        weight: 15,
        isSample: false,
      },
    ],
  },
  {
    problem: {
      id: 'tt-ot-05-dem-so-nguyen-to',
      slug: 'on-tap-dem-so-nguyen-to',
      title: 'Bài 5: Đếm Số Nguyên Tố Trong Dãy',
      difficulty: 'easy',
      tags: ['Ôn tập cuối khóa', 'Số học', 'Vòng lặp'],
      timeLimitMs: 1000,
      memoryLimitMb: 128,
      scoringMode: 'weighted',
      maxScore: 100,
      testCaseCount: 8,
      isPublished: true,
      statementMd: `Viết chương trình Python thực hiện các yêu cầu sau:

- Nhập vào số nguyên dương $n$ là số lượng phần tử cần nhập.
- Tiếp theo, nhập liên tiếp $n$ số nguyên (mỗi số trên một dòng).
- Kiểm tra từng số vừa nhập có phải là **số nguyên tố** hay không.
- Đếm số lượng số nguyên tố xuất hiện trong dãy.
- In ra màn hình tổng số lượng số nguyên tố tìm được.

## Dữ liệu vào (Input)
- Dòng 1: Số nguyên dương $n$ ($1 \\le n \\le 10^4$).
- $n$ dòng tiếp theo: Mỗi dòng chứa một số nguyên $a_i$.

## Dữ liệu ra (Output)
Một số nguyên duy nhất là tổng số lượng số nguyên tố trong dãy.`,
      sampleCases: [
        {
          input: '5\n2\n4\n7\n9\n11',
          output: '3',
          explanation: 'Các số nguyên tố trong dãy là 2, 7, 11 (tổng cộng 3 số).',
        },
      ],
      starterCode: `def is_prime(x: int) -> bool:
    if x < 2:
        return False
    # Kiểm tra số nguyên tố
    return True

n = int(input())
count = 0
for _ in range(n):
    num = int(input())
    if is_prime(num):
        count += 1
print(count)
`,
    },
    testCases: [
      { ordinal: 1, input: '5\n2\n4\n7\n9\n11\n', expectedOutput: '3\n', weight: 10, isSample: true },
      { ordinal: 2, input: '6\n-5\n0\n1\n2\n3\n4\n', expectedOutput: '2\n', weight: 10, isSample: false },
      { ordinal: 3, input: '4\n1\n4\n6\n9\n', expectedOutput: '0\n', weight: 10, isSample: false },
      { ordinal: 4, input: '5\n2\n3\n5\n7\n13\n', expectedOutput: '5\n', weight: 10, isSample: false },
      { ordinal: 5, input: '6\n17\n19\n21\n23\n25\n97\n', expectedOutput: '4\n', weight: 15, isSample: false },
      { ordinal: 6, input: '1\n2\n', expectedOutput: '1\n', weight: 15, isSample: false },
      { ordinal: 7, input: '8\n-7\n-2\n0\n1\n49\n121\n169\n101\n', expectedOutput: '1\n', weight: 15, isSample: false },
      { ordinal: 8, input: '7\n997\n998\n999\n1009\n7919\n7920\n10007\n', expectedOutput: '4\n', weight: 15, isSample: false },
    ],
  },
];

export function buildSeedContests(now = new Date()): Omit<Contest, 'createdBy' | 'createdAt' | 'updatedAt'>[] {
  const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
  const inFourteenDays = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000).toISOString();

  return [
    {
      id: 'tt-on-tap-cuoi-khoa',
      slug: 'on-tap-cuoi-khoa',
      title: 'Ôn tập cuối khoá',
      description:
        'Bộ 5 bài tập Python ôn tập cuối khóa (Phân loại chuỗi, Tính chỉ số BMI, Đếm nguyên âm, Cập nhật Dictionary và Đếm số nguyên tố). Chấm điểm chi tiết từng test case theo thể thức IOI.',
      mode: 'ioi',
      startTime: oneHourAgo,
      endTime: inFourteenDays,
      problemRefs: [
        { problemId: 'tt-ot-01-phan-loai-chuoi', label: 'A', maxPoints: 100 },
        { problemId: 'tt-ot-02-chi-so-bmi', label: 'B', maxPoints: 100 },
        { problemId: 'tt-ot-03-dem-nguyen-am', label: 'C', maxPoints: 100 },
        { problemId: 'tt-ot-04-cap-nhat-dictionary', label: 'D', maxPoints: 100 },
        { problemId: 'tt-ot-05-dem-so-nguyen-to', label: 'E', maxPoints: 100 },
      ],
      isPublished: true,
    },
  ];
}
