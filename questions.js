window.EXAM_CONFIG = Object.freeze({
  MAX_VIOLATIONS: 3,
  EXAM_DURATION_SECONDS: 60 * 60,
  COOLDOWN_MS: 900,
  IDLE_TIMEOUT_SECONDS: 45,
  HEARTBEAT_INTERVAL_MS: 3000,
  HEARTBEAT_DRIFT_LIMIT_MS: 10000,
  DEFAULT_ROOM_CODE: "EXAM-2026-LIVE",
  // Optional: Paste a Firebase Realtime Database URL here for dedicated institutional cloud storage
  DEFAULT_FIREBASE_URL: ""
});

window.DEMO_ACCOUNTS = Object.freeze({
  students: Object.freeze({
    "2026-1041": "Alex Rivera",
    "2026-1042": "Bianca Morales",
    "2026-1043": "Carlos Mendoza",
    "2026-1044": "Denise Soriano"
  }),
  professors: Object.freeze({
    "PROF-101": { pass: "proctor2026", name: "Prof. Nathaniel Reyes" },
    "PROF-102": { pass: "proctor2026", name: "Prof. Clarissa Lim" }
  }),
  admins: Object.freeze({
    "ADMIN-01": { pass: "misadmin2026", name: "MIS Systems Administrator" },
    "MIS-ROOT": { pass: "misadmin2026", name: "MIS Assessment Operations" }
  })
});

window.EXAM_QUESTIONS = Object.freeze([
  { q: "Which HTTP status code indicates that the server refuses to authorize a valid request?", options: ["401 Unauthorized", "403 Forbidden", "404 Not Found", "502 Bad Gateway"], ans: 1 },
  { q: "What is the worst-case time complexity of searching in a balanced Binary Search Tree?", options: ["O(1)", "O(log n)", "O(n)", "O(n log n)"], ans: 1 },
  { q: "Which cryptographic property ensures that data has not been altered in transit?", options: ["Confidentiality", "Integrity", "Availability", "Non-repudiation"], ans: 1 },
  { q: "Which protocol translates human-readable domain names into IP addresses?", options: ["DHCP", "DNS", "ARP", "SNMP"], ans: 1 },
  { q: "Which OSI layer is responsible for logical addressing and packet routing?", options: ["Data Link Layer", "Network Layer", "Transport Layer", "Session Layer"], ans: 1 },
  { q: "Which data structure operates on a Last-In, First-Out (LIFO) principle?", options: ["Queue", "Stack", "Linked List", "Heap"], ans: 1 },
  { q: "What is the default port number for HTTPS traffic?", options: ["21", "80", "443", "8080"], ans: 2 },
  { q: "Which SQL command is used to remove all rows from a table without logging individual row deletions?", options: ["DELETE", "DROP", "TRUNCATE", "REMOVE"], ans: 2 },
  { q: "In relational databases, what does ACID stand for?", options: ["Atomicity, Consistency, Isolation, Durability", "Access, Control, Integrity, Data", "Association, Commit, Index, Design", "Atomicity, Concurrency, Isolation, Dependency"], ans: 0 },
  { q: "Which sorting algorithm has an average-case time complexity of O(n log n) and uses divide-and-conquer?", options: ["Bubble Sort", "Insertion Sort", "Merge Sort", "Selection Sort"], ans: 2 },
  { q: "What does CPU stand for?", options: ["Central Processing Unit", "Computer Personal Unit", "Central Program Utility", "Control Processing Unit"], ans: 0 },
  { q: "Which protocol provides connection-oriented, reliable data delivery?", options: ["UDP", "IP", "TCP", "ICMP"], ans: 2 },
  { q: "What is the binary representation of the decimal number 25?", options: ["11001", "10101", "11010", "10011"], ans: 0 },
  { q: "Which of the following is a volatile memory type?", options: ["SSD", "ROM", "RAM", "Flash Drive"], ans: 2 },
  { q: "In Git, which command downloads changes from a remote repository without merging them?", options: ["git pull", "git fetch", "git clone", "git push"], ans: 1 },
  { q: "Which HTML tag is used to define an unordered bulleted list?", options: ["<ol>", "<ul>", "<li>", "<dl>"], ans: 1 },
  { q: "Which CSS property controls the space inside an element's border?", options: ["margin", "padding", "spacing", "gap"], ans: 1 },
  { q: "What does JSON stand for?", options: ["Java Source Object Notation", "JavaScript Object Notation", "Java Standard Output Network", "Joined Syntax Object Name"], ans: 1 },
  { q: "Which attack involves injecting malicious SQL statements into an entry field?", options: ["Cross-Site Scripting", "SQL Injection", "CSRF", "DDoS"], ans: 1 },
  { q: "Which IPv4 address class supports up to 254 hosts per network by default?", options: ["Class A", "Class B", "Class C", "Class D"], ans: 2 },
  { q: "What is the purpose of a subnet mask?", options: ["Encrypt network packets", "Separate network ID from host ID", "Assign MAC addresses", "Block unauthorized ports"], ans: 1 },
  { q: "Which scheduling algorithm executes processes in the exact order they arrive?", options: ["Round Robin", "Shortest Job First", "First-Come, First-Served", "Priority Scheduling"], ans: 2 },
  { q: "What condition occurs when two or more processes wait indefinitely for resources held by each other?", options: ["Starvation", "Deadlock", "Thrashing", "Race Condition"], ans: 1 },
  { q: "Which Linux command displays the current working directory?", options: ["ls", "cd", "pwd", "dir"], ans: 2 },
  { q: "Which asymmetric encryption algorithm is widely used for secure key exchange and digital signatures?", options: ["AES", "DES", "RSA", "Blowfish"], ans: 2 },
  { q: "What is the size of an IPv6 address in bits?", options: ["32 bits", "64 bits", "128 bits", "256 bits"], ans: 2 },
  { q: "Which data structure uses key-value pairs for O(1) average lookup time?", options: ["Binary Tree", "Hash Table", "Doubly Linked List", "Queue"], ans: 1 },
  { q: "In object-oriented programming, what allows a subclass to provide a specific implementation of a parent method?", options: ["Encapsulation", "Polymorphism / Overriding", "Abstraction", "Instantiation"], ans: 1 },
  { q: "Which HTTP method is idempotent and typically used to replace an entire resource?", options: ["POST", "PATCH", "PUT", "CONNECT"], ans: 2 },
  { q: "What does API stand for?", options: ["Application Programming Interface", "Automated Protocol Integration", "Applied Process Instruction", "Application Process Identifier"], ans: 0 },
  { q: "Which device operates primarily at Layer 2 of the OSI model using MAC addresses?", options: ["Router", "Switch", "Hub", "Repeater"], ans: 1 },
  { q: "Which cryptographic function produces a fixed-length digest from arbitrary-length input?", options: ["Symmetric Cipher", "Hash Function", "Public Key", "Block Cipher"], ans: 1 },
  { q: "What is the hexadecimal equivalent of binary 1111?", options: ["E", "F", "10", "D"], ans: 1 },
  { q: "Which command-line tool tests network reachability using ICMP Echo Request packets?", options: ["traceroute", "netstat", "ping", "nslookup"], ans: 2 },
  { q: "In databases, what is a foreign key?", options: ["A primary key encrypted for security", "A field linking to the primary key of another table", "An index on text columns", "A duplicate unique key"], ans: 1 },
  { q: "Which normal form eliminates partial dependencies on a composite primary key?", options: ["1NF", "2NF", "3NF", "BCNF"], ans: 1 },
  { q: "Which protocol automatically assigns IP addresses to devices on a network?", options: ["DNS", "DHCP", "FTP", "SMTP"], ans: 1 },
  { q: "What is the main role of an operating system kernel?", options: ["Render web pages", "Manage hardware resources and system calls", "Compile high-level code", "Store user documents"], ans: 1 },
  { q: "Which JavaScript keyword declares a block-scoped variable that cannot be reassigned?", options: ["var", "let", "const", "static"], ans: 2 },
  { q: "What does XSS stand for in web security?", options: ["Cross-Site Scripting", "External Server Security", "XML Style Sheet", "Cross-System Sync"], ans: 0 },
  { q: "Which traversal visits the left subtree, root node, and then right subtree in a BST?", options: ["Pre-order", "In-order", "Post-order", "Level-order"], ans: 1 },
  { q: "What is 2^10 equal to?", options: ["512", "1000", "1024", "2048"], ans: 2 },
  { q: "Which protocol is used primarily for sending outgoing email between servers?", options: ["POP3", "IMAP", "SMTP", "SNMP"], ans: 2 },
  { q: "What does RAID 1 provide for storage drives?", options: ["Striping without parity", "Disk mirroring for redundancy", "Double capacity pooling", "Cache acceleration only"], ans: 1 },
  { q: "Which logic gate outputs 1 only when both inputs are 1?", options: ["OR", "XOR", "AND", "NAND"], ans: 2 },
  { q: "In Big-O notation, which complexity grows the fastest as input size n increases?", options: ["O(n log n)", "O(n^2)", "O(2^n)", "O(n^3)"], ans: 2 },
  { q: "Which file permission value in Linux grants read, write, and execute to the owner only?", options: ["700", "755", "644", "777"], ans: 0 },
  { q: "What is the primary purpose of a firewall?", options: ["Increase internet bandwidth", "Filter incoming and outgoing network traffic based on rules", "Compress HTTP responses", "Assign domain names"], ans: 1 },
  { q: "Which HTTP status code indicates a resource was permanently moved to a new URL?", options: ["301", "302", "400", "500"], ans: 0 },
  { q: "Which principle states that users should only be given the minimum access necessary to perform their job?", options: ["Defense in Depth", "Principle of Least Privilege", "Security by Obscurity", "Zero Trust Routing"], ans: 1 }
]);
