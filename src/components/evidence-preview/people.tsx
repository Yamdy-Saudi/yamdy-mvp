import { useState, type FormEvent } from "react";
import { ArrowRight, Camera, ClipboardList, ShieldCheck, UserPlus } from "lucide-react";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { branches, roles, team, type Branch, type Member, type Role } from "./fixtures";

type Contact = { name: string; email: string };

export function AccessScreen({
  mode,
  onChangeMode,
  onSignIn,
  onRegister,
}: {
  mode: "register" | "signin";
  onChangeMode: (mode: "register" | "signin") => void;
  onSignIn: (role: Role, branch: Branch) => void;
  onRegister: (name: string, owner: Contact) => void;
}) {
  const [role, setRole] = useState<Role>("Owner");
  const registering = mode === "register";
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (registering) {
      onRegister(String(data.get("restaurant")).trim(), {
        name: String(data.get("name")).trim(),
        email: String(data.get("email")).trim(),
      });
    } else {
      onSignIn(role, (data.get("branch") ?? "Hittin") as Branch);
    }
  }

  return (
    <main className="ep-access-card">
      <section className="ep-intro">
        <span className="ep-icon ep-large-icon">
          <ShieldCheck />
        </span>
        <div>
          <h1>Order evidence in one place</h1>
          <p>Find packing photos and receipt checks when a delivery claim comes in.</p>
        </div>
        <div className="ep-intro-list">
          <div>
            <Camera />
            <span>
              <strong>Order uploads</strong>
              <small>See which photos passed, flagged a mismatch, or need review.</small>
            </span>
          </div>
          <div>
            <ClipboardList />
            <span>
              <strong>Claim lookup</strong>
              <small>Find a claim and open the packing evidence for its order.</small>
            </span>
          </div>
        </div>
      </section>
      <section className="ep-auth">
        <nav className="ep-auth-nav" aria-label="Account options">
          <button
            type="button"
            aria-current={registering ? "page" : undefined}
            onClick={() => onChangeMode("register")}
          >
            Register restaurant
          </button>
          <button
            type="button"
            aria-current={!registering ? "page" : undefined}
            onClick={() => onChangeMode("signin")}
          >
            Sign in
          </button>
        </nav>
        <div className="ep-heading">
          <h2>{registering ? "Register your restaurant" : "Welcome back"}</h2>
          <p>
            {registering
              ? "Request a Yamdy workspace for your restaurant and its branches."
              : "Choose a sample account to preview the workspace it can access."}
          </p>
        </div>
        <form key={mode} className="ep-form" onSubmit={submit}>
          {registering ? (
            <>
              <label>
                Restaurant name
                <input name="restaurant" defaultValue="Saffron Kitchen" required />
              </label>
              <label>
                Your name
                <input name="name" defaultValue="Noura Saleh" required />
              </label>
              <label>
                Work email
                <input name="email" type="email" defaultValue="noura@example.com" required />
              </label>
              <label>
                Password
                <input
                  type="password"
                  autoComplete="new-password"
                  defaultValue="sample-password"
                  required
                />
              </label>
              <p className="ep-muted">
                Yamdy Operations reviews your request before workspace access opens. Use sample
                details in this preview.
              </p>
            </>
          ) : (
            <>
              <label>
                Sample account
                <select value={role} onChange={(event) => setRole(event.target.value as Role)}>
                  {roles.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
              </label>
              {role === "Branch manager" && (
                <label>
                  Assigned branch
                  <select name="branch">
                    {branches.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Work email
                <input
                  type="email"
                  value={team.find((member) => member.role === role)?.email}
                  readOnly
                />
              </label>
              <label>
                Password
                <input type="password" value="sample-password" readOnly />
              </label>
            </>
          )}
          <Button type="submit">
            {registering ? "Submit registration" : "Sign in"} <ArrowRight />
          </Button>
        </form>
      </section>
    </main>
  );
}

export function TeamScreen({ owner }: { owner: Contact }) {
  const [members, setMembers] = useState(team);
  const [editor, setEditor] = useState<Member | "new" | null>(null);
  const [role, setRole] = useState<Role>("Branch manager");
  const [message, setMessage] = useState("");
  const existing = editor && editor !== "new" ? editor : null;

  function open(member: Member | "new") {
    setRole(member === "new" ? "Branch manager" : member.role);
    setEditor(member);
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const member: Member = {
      name: String(data.get("name")).trim(),
      email: existing?.email ?? String(data.get("email")).trim(),
      role,
      branch: (data.get("branch") ?? existing?.branch ?? "Hittin") as Branch,
      status: existing ? (data.get("status") as Member["status"]) : "Invited",
    };
    setMembers((current) =>
      existing
        ? current.map((item) => (item.email === existing.email ? member : item))
        : [...current, member],
    );
    setMessage(existing ? "Sample access updated." : "Sample invitation added.");
    setEditor(null);
  }

  return (
    <>
      <header className="ep-page-heading ep-heading">
        <div>
          <h1>Team access</h1>
          <p>Invite managers and choose which branches they can view.</p>
        </div>
        <Button onClick={() => open("new")}>
          <UserPlus /> Invite manager
        </Button>
      </header>
      <div className="ep-card ep-table-card">
        <div className="ep-table-heading">
          <h2>Workspace members</h2>
          <p>
            Restaurant managers can view all branches. Branch managers see their assigned branch.
          </p>
        </div>
        <div className="ep-table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Role</th>
                <th scope="col">Branch access</th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <tr key={member.email}>
                  <td>
                    <strong>{member.role === "Owner" ? owner.name : member.name}</strong>
                    <small>{member.role === "Owner" ? owner.email : member.email}</small>
                  </td>
                  <td>{member.role}</td>
                  <td>{member.role === "Branch manager" ? member.branch : "All branches"}</td>
                  <td>
                    <span
                      className={
                        "ep-pill " +
                        (member.status === "Active"
                          ? "ep-good"
                          : member.status === "Invited"
                            ? "ep-warn"
                            : "ep-neutral")
                      }
                    >
                      <i />
                      {member.status}
                    </span>
                  </td>
                  <td>
                    {member.role !== "Owner" && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => open(member)}
                        aria-label={"Edit access for " + member.name}
                      >
                        Edit access
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {message && (
        <p className="ep-feedback" role="status">
          {message}
        </p>
      )}
      <Dialog
        open={Boolean(editor)}
        onOpenChange={(open) => {
          if (!open) setEditor(null);
        }}
      >
        <DialogContent className="ep ep-dialog">
          <DialogHeader>
            <DialogTitle>{existing ? "Edit manager access" : "Invite a manager"}</DialogTitle>
            <DialogDescription>
              Changes are visible for this preview session only.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={save} className="ep-form">
            <label>
              Name
              <input name="name" defaultValue={existing?.name} required />
            </label>
            <label>
              Work email
              <input
                name="email"
                type="email"
                defaultValue={existing?.email}
                readOnly={Boolean(existing)}
                required
                onChange={(event) => {
                  const email = event.target.value.trim().toLowerCase();
                  event.target.setCustomValidity(
                    !existing &&
                      [owner.email, ...members.map((member) => member.email)].some(
                        (value) => value.toLowerCase() === email,
                      )
                      ? "This email already belongs to a workspace member."
                      : "",
                  );
                }}
              />
            </label>
            <label>
              Role
              <select value={role} onChange={(event) => setRole(event.target.value as Role)}>
                {roles
                  .filter((item) => item !== "Owner")
                  .map((item) => (
                    <option key={item}>{item}</option>
                  ))}
              </select>
            </label>
            {role === "Branch manager" && (
              <label>
                Assigned branch
                <select name="branch" defaultValue={existing?.branch}>
                  {branches.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
              </label>
            )}
            {existing && (
              <label>
                Access status
                <select name="status" defaultValue={existing.status}>
                  <option>Active</option>
                  <option>Invited</option>
                  <option>Inactive</option>
                </select>
              </label>
            )}
            <DialogFooter>
              <Button type="submit">
                {existing ? "Save preview changes" : "Add sample invitation"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
