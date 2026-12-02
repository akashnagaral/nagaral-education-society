import { verifyPassword } from "@/lib/password";

export type CollegeId = "ntss" | "nes";
export type UserRole = "ceo" | "admin" | "teacher" | "student";
export type ClassLevel = "pu1" | "pu2";
export type Audience =
  | "all"
  | "pu1"
  | "pu2"
  | "teachers"
  | "admins";
export type DocType = "result" | "notes" | "announcement" | "other";

export type PortalUser = {
  username: string;
  /** scrypt hash — never store a plain password here (this repo is public). */
  passwordHash: string;
  displayName: string;
  role: UserRole;
  college?: CollegeId;
  classLevel?: ClassLevel;
};

export type SessionUser = {
  username: string;
  displayName: string;
  role: UserRole;
  college?: CollegeId;
  classLevel?: ClassLevel;
};

export type PortalDocument = {
  id: string;
  title: string;
  description: string;
  docType: DocType;
  college: CollegeId;
  audience: Audience[];
  fileName: string;
  filePath: string;
  fileUrl: string;
  uploadedBy: string;
  createdAt: string;
  expiresAt: string;
};

/**
 * College portal logins. Only password hashes live here.
 * To change a password: `node scripts/hash-password.mjs "new password"`
 * (or `--random`), paste the hash below, then redeploy.
 */
export const PORTAL_USERS: PortalUser[] = [
  {
    username: "owner@nes.com",
    passwordHash:
      "scrypt$WTO2j501vSUY395iZC3TGQ==$RrCPxUlm9oPui07y1INelPMiSk4R1Gyq6yDHqxwyfoU=",
    displayName: "CEO / Owner",
    role: "ceo",
  },
  {
    username: "admin.ntss@nes.com",
    passwordHash:
      "scrypt$S6PXsjF/n85CgAl99r9clA==$Qsbtwp/dK/kyry5if64chc0zGveee/OKEvlz2vkzOo0=",
    displayName: "NTSS Admin",
    role: "admin",
    college: "ntss",
  },
  {
    username: "admin.alnavar@nes.com",
    passwordHash:
      "scrypt$yg0mMcLaWi1MVrV/w7hG1w==$blqqfhpNECXTwcfIAEFdbfxAHNgSlZFm3xp+JBJah00=",
    displayName: "NES Admin",
    role: "admin",
    college: "nes",
  },
  {
    username: "faculty.ntss@nes.com",
    passwordHash:
      "scrypt$oUmLuLBF1Ak0KrbcVQCZ7g==$xK7wTXVqP3H2+KBo6RigrB3oZNNLM9V5PS4XL/pek6g=",
    displayName: "NTSS Teacher",
    role: "teacher",
    college: "ntss",
  },
  {
    username: "faculty.alnavar@nes.com",
    passwordHash:
      "scrypt$TUj2VClTtXJSfHUtqJ+YZg==$y8ogsrWRdRLnFltxbBsKK0beN5qZDYFWqgHvZrkVSZ4=",
    displayName: "NES Teacher",
    role: "teacher",
    college: "nes",
  },
  {
    username: "pu1.ntss@nes.com",
    passwordHash:
      "scrypt$shD0KvgJyQzR0S8JFbzcSg==$rB3QNjvehZqDN1GGHWG4i/OIsCjSR9sTDYUAoAKwOZ8=",
    displayName: "NTSS PU-I Students",
    role: "student",
    college: "ntss",
    classLevel: "pu1",
  },
  {
    username: "pu2.ntss@nes.com",
    passwordHash:
      "scrypt$XN/ERkSGCyoMXOD9DkszmA==$1BPTxKIcWPt0c3IPk71f+TZWY2/9BJ0C8JKOVcM5FHs=",
    displayName: "NTSS PU-II Students",
    role: "student",
    college: "ntss",
    classLevel: "pu2",
  },
  {
    username: "pu1.alnavar@nes.com",
    passwordHash:
      "scrypt$hVxyKe942thUylUhWnTbDA==$Vd+55H/ISvh++jwn9agS7aRFQG6BXrnEFi11BAPja/A=",
    displayName: "NES PU-I Students",
    role: "student",
    college: "nes",
    classLevel: "pu1",
  },
  {
    username: "pu2.alnavar@nes.com",
    passwordHash:
      "scrypt$g4KKMOuBvMI1FwrHxYQeFA==$fwRiWG11wpClo1fvlnqNi87LAaGwZe8o5Uczb9Slf/0=",
    displayName: "NES PU-II Students",
    role: "student",
    college: "nes",
    classLevel: "pu2",
  },
];

export const AUDIENCE_OPTIONS: { id: Audience; label: string }[] = [
  { id: "all", label: "Everyone at this college" },
  { id: "pu1", label: "PU-I students" },
  { id: "pu2", label: "PU-II students" },
  { id: "teachers", label: "Teachers" },
  { id: "admins", label: "Admins" },
];

export const DOC_TYPE_OPTIONS: { id: DocType; label: string }[] = [
  { id: "announcement", label: "Announcement" },
  { id: "notes", label: "Notes / study material" },
  { id: "result", label: "Result" },
  { id: "other", label: "Other document" },
];

/** Constant-ish time: always hashes, even when the user does not exist. */
const DUMMY_HASH =
  "scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";

export function findUser(username: string, password: string) {
  const user = PORTAL_USERS.find((u) => u.username === username.trim().toLowerCase());
  const ok = verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  return user && ok ? user : undefined;
}

export function toSessionUser(user: PortalUser): SessionUser {
  return {
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    college: user.college,
    classLevel: user.classLevel,
  };
}

export function collegeLabel(id?: CollegeId) {
  if (id === "ntss") return "NTSS Dharwad";
  if (id === "nes") return "NES Alnavar";
  return "All";
}

/** Can this user see a document? */
export function canViewDocument(user: SessionUser, doc: PortalDocument) {
  if (user.role === "ceo") return true;
  if (!user.college || user.college !== doc.college) return false;

  // Staff manage/view all documents for their college
  if (user.role === "admin" || user.role === "teacher") return true;

  if (doc.audience.includes("all")) return true;

  if (user.role === "student" && user.classLevel) {
    return doc.audience.includes(user.classLevel);
  }

  return false;
}

export function canUpload(user: SessionUser) {
  return user.role === "admin" || user.role === "teacher";
}
