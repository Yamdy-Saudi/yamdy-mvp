export type RestaurantBranch = {
  name: string;
  city: string;
};

export const sampleBranches: RestaurantBranch[] = [
  { name: "Hittin", city: "Riyadh" },
  { name: "Al Rabie", city: "Riyadh" },
  { name: "Al Dabab", city: "Riyadh" },
];
export type Role = "Owner" | "Restaurant manager" | "Branch manager";
export const roles: Role[] = ["Owner", "Restaurant manager", "Branch manager"];

export const evidenceStatuses = ["OK", "Items mismatch", "Needs review"] as const;
export type EvidenceStatus = (typeof evidenceStatuses)[number];

export type Upload = {
  status: EvidenceStatus;
  time: string;
  operator: string;
  quality: string;
  note: string;
  crop?: boolean;
  expired?: boolean;
  samplePhoto?: boolean;
};

export type Order = {
  id: string;
  app: "Keeta" | "HungerStation" | "Jahez";
  branch: string;
  receiptBranch?: string;
  items: string[];
  uploads: [Upload, ...Upload[]];
};

const keetaMealOrderId = "7200000000007416";
const hungerStationFamilyOrderId = "7200000000005832";

export const orders: Order[] = [
  {
    id: keetaMealOrderId,
    app: "Keeta",
    branch: "Hittin",
    receiptBranch: "Hittin",
    items: ["1 × Chicken meal", "1 × Fries", "1 × Soft drink"],
    uploads: [
      {
        status: "OK",
        time: "Dec 11 · 14:32",
        operator: "Fahad Nasser",
        quality: "Good",
        note: "The meal box, fries carton and drink are visible.",
        crop: true,
        samplePhoto: true,
      },
      {
        status: "Items mismatch",
        time: "Dec 11 · 14:27",
        operator: "Mariam Saad",
        quality: "Fair",
        note: "The drink isn’t visible in this submission.",
      },
    ],
  },
  {
    id: hungerStationFamilyOrderId,
    app: "HungerStation",
    branch: "Al Rabie",
    receiptBranch: "Al Rabie",
    items: ["1 × Family meal", "2 × Rice"],
    uploads: [
      {
        status: "Items mismatch",
        time: "Dec 11 · 14:18",
        operator: "Khalid Mansour",
        quality: "Good",
        note: "One rice portion isn’t visible.",
      },
    ],
  },
  {
    id: "7200000000001928",
    app: "Keeta",
    branch: "Hittin",
    items: ["1 × Chicken meal"],
    uploads: [
      {
        status: "Needs review",
        time: "Dec 11 · 13:54",
        operator: "Fahad Nasser",
        quality: "Poor",
        note: "Part of the order number is obscured. Check the original receipt before relying on this match.",
      },
    ],
  },
  {
    id: "7200000000002664",
    app: "Jahez",
    branch: "Al Dabab",
    receiptBranch: "Al Dabab",
    items: ["2 × Chicken meals"],
    uploads: [
      {
        status: "OK",
        time: "Dec 11 · 13:40",
        operator: "Yousef Hamad",
        quality: "Good",
        note: "Both meal boxes are visible.",
      },
    ],
  },
  {
    id: "7200000000003095",
    app: "HungerStation",
    branch: "Hittin",
    receiptBranch: "Hittin",
    items: ["2 × Chicken meals", "2 × Soft drinks"],
    uploads: [
      {
        status: "OK",
        time: "Dec 11 · 12:45",
        operator: "Mariam Saad",
        quality: "Good",
        note: "Both meals and drinks are visible.",
      },
    ],
  },
  {
    id: "7200000000008920",
    app: "Keeta",
    branch: "Al Rabie",
    receiptBranch: "Al Rabie",
    items: ["1 × Family meal", "1 × Fries"],
    uploads: [
      {
        status: "OK",
        time: "Dec 10 · 19:24",
        operator: "Khalid Mansour",
        quality: "Good",
        note: "The family meal box and fries carton are visible.",
      },
    ],
  },
  {
    id: "7210000000007416",
    app: "HungerStation",
    branch: "Al Dabab",
    receiptBranch: "Al Dabab",
    items: ["1 × Soup", "1 × Rice"],
    uploads: [
      {
        status: "OK",
        time: "Aug 22 · 12:10",
        operator: "Yousef Hamad",
        quality: "Good",
        note: "The soup and rice containers were visible.",
        expired: true,
      },
    ],
  },
];

export type Claim = {
  id: string;
  orderId: string;
  app: Order["app"];
  branch: string;
  reason: string;
  reported: string;
  status: "Open" | "Appeal in review" | "Closed";
  charge: string;
  summary: string;
};

export const claims: Claim[] = [
  {
    id: "CL-1042",
    orderId: keetaMealOrderId,
    app: "Keeta",
    branch: "Hittin",
    reason: "Missing item",
    reported: "Dec 11 · 16:10",
    status: "Open",
    charge: "SAR 8.00",
    summary:
      "Customer reported the drink missing. Two packing submissions are available for this order.",
  },
  {
    id: "CL-1038",
    orderId: hungerStationFamilyOrderId,
    app: "HungerStation",
    branch: "Al Rabie",
    reason: "Missing item",
    reported: "Dec 11 · 15:23",
    status: "Appeal in review",
    charge: "SAR 12.00",
    summary:
      "Customer reported a missing rice portion. The sample case is awaiting a platform decision.",
  },
  {
    id: "CL-1029",
    orderId: "7200000000004309",
    app: "Jahez",
    branch: "Al Dabab",
    reason: "Damaged packaging",
    reported: "Dec 10 · 20:40",
    status: "Closed",
    charge: "SAR 24.00",
    summary:
      "Customer reported damaged packaging. This sample case has no linked packing evidence.",
  },
];

export type Member = {
  name: string;
  email: string;
  role: Role;
  branch?: string;
  status: "Active" | "Invited" | "Inactive";
};

export const team: Member[] = [
  {
    name: "Noura Saleh",
    email: "noura@example.com",
    role: "Owner",
    branch: "Hittin",
    status: "Active",
  },
  {
    name: "Omar Ali",
    email: "omar@example.com",
    role: "Restaurant manager",
    branch: "Hittin",
    status: "Active",
  },
  {
    name: "Layla Hassan",
    email: "layla@example.com",
    role: "Branch manager",
    branch: "Hittin",
    status: "Active",
  },
  {
    name: "Rami Khalid",
    email: "rami@example.com",
    role: "Branch manager",
    branch: "Al Rabie",
    status: "Invited",
  },
];
