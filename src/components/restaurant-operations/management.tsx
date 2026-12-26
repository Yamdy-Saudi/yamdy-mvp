import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Building2, Clipboard, Plus, ShieldCheck, UserPlus } from "lucide-react";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import {
  evidenceFunction,
  restaurantRpc,
  restaurantTime,
  type Branch,
  type ManagerRole,
  type Member,
  type Registration,
  type Source,
  type SyncPage,
  type Team,
} from "../../lib/restaurant-operations";

export function Problem({ error }: { error: unknown }) {
  return (
    <p className="ep-form-error" role="alert">
      {error instanceof Error ? error.message : "Something went wrong. Try again."}
    </p>
  );
}

export function RestaurantBranches({
  workspace,
  branches,
  reload,
  onOrders,
}: {
  workspace: string;
  branches: Branch[];
  reload: () => Promise<unknown>;
  onOrders: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError(null);
    try {
      await restaurantRpc("restaurant_add_branch", {
        p_workspace: workspace,
        p_name: String(data.get("name")),
        p_city: String(data.get("city")),
      });
      await reload();
      setAdding(false);
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="ep-page-heading ep-heading">
        <div>
          <h1>Branches</h1>
          <p>Set up locations for order and claim lookup and assign managers in Team.</p>
        </div>
        {branches.length > 0 && (
          <Button
            onClick={() => {
              setError(null);
              setAdding(true);
            }}
          >
            <Plus /> Add branch
          </Button>
        )}
      </header>
      <section className="ep-card ep-table-card">
        <div className="ep-table-heading">
          <h2>Restaurant locations</h2>
          <p>Use the exact operator branch name recorded in the evidence workbook.</p>
        </div>
        {branches.length ? (
          <div className="ep-table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Branch name</th>
                  <th scope="col">City</th>
                </tr>
              </thead>
              <tbody>
                {branches.map((branch) => (
                  <tr key={branch.id}>
                    <td>
                      <strong>{branch.name}</strong>
                    </td>
                    <td>{branch.city}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="ep-empty">
            <span className="ep-icon">
              <Building2 />
            </span>
            <strong>Add your first branch</strong>
            <Button
              onClick={() => {
                setError(null);
                setAdding(true);
              }}
            >
              <Plus /> Add branch
            </Button>
          </div>
        )}
      </section>
      {branches.length > 0 && (
        <div className="ep-branch-actions">
          <Button variant="outline" onClick={onOrders}>
            Open orders <ArrowRight />
          </Button>
        </div>
      )}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="ep ep-dialog">
          <DialogHeader>
            <DialogTitle>Add branch</DialogTitle>
            <DialogDescription>Enter the branch name and city.</DialogDescription>
          </DialogHeader>
          <form className="ep-form" onSubmit={(event) => void add(event)}>
            <label>
              Branch name
              <input name="name" minLength={2} maxLength={120} required />
            </label>
            <label>
              City
              <input name="city" minLength={2} maxLength={120} required />
            </label>
            {error != null && <Problem error={error} />}
            <DialogFooter>
              <Button type="submit" disabled={busy}>
                {busy ? "Creating…" : "Create branch"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

const roleName = {
  owner: "Owner",
  general_manager: "Restaurant manager",
  viewer: "Branch manager",
};

export function RestaurantTeam({ workspace, branches }: { workspace: string; branches: Branch[] }) {
  const query = useQuery({
    queryKey: ["restaurant", "team", workspace],
    queryFn: async () =>
      (await restaurantRpc("restaurant_team", { p_workspace: workspace })) as unknown as Team,
  });
  const [edit, setEdit] = useState<Member | "invite" | null>(null);
  const [role, setRole] = useState<ManagerRole>("general_manager");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  const member = edit === "invite" ? null : edit;
  const branchName = (id: string | null) =>
    id
      ? (branches.find((branch) => branch.id === id)?.name ?? "Branch unavailable")
      : "All branches";

  function open(next: Member | "invite") {
    setError(null);
    setRole(next === "invite" || next.role === "owner" ? "general_manager" : next.role);
    setEdit(next);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const branch = role === "viewer" ? String(data.get("branch")) : null;
    setBusy(true);
    setError(null);
    try {
      if (member) {
        await restaurantRpc("restaurant_update_manager", {
          p_workspace: workspace,
          p_member: member.id,
          p_role: role,
          p_branch: branch,
          p_active: data.get("status") === "active",
        });
      } else {
        const token = await restaurantRpc("restaurant_invite", {
          p_workspace: workspace,
          p_email: String(data.get("email")),
          p_role: role,
          p_branch: branch,
        });
        setLink(
          new URL(
            "/operations#invite=" + encodeURIComponent(token as string),
            window.location.origin,
          ).href,
        );
        setCopied(false);
      }
      setEdit(null);
      await query.refetch();
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    setBusy(true);
    setError(null);
    try {
      await restaurantRpc("restaurant_revoke_invite", { p_workspace: workspace, p_invite: id });
      await query.refetch();
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="ep-page-heading ep-heading">
        <div>
          <h1>Team access</h1>
          <p>Invite managers and choose which branches they can view.</p>
        </div>
        <Button onClick={() => open("invite")}>
          <UserPlus /> Invite manager
        </Button>
      </header>
      {(query.error || (error != null && !edit)) && <Problem error={query.error ?? error} />}
      {query.isPending ? (
        <p role="status">Loading team…</p>
      ) : (
        query.data && (
          <section className="ep-card ep-table-card">
            <div className="ep-table-heading">
              <h2>Workspace members</h2>
              <p>
                Restaurant managers see all branches. Branch managers see their assigned branch.
              </p>
            </div>
            <div className="ep-table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Name and email</th>
                    <th scope="col">Role</th>
                    <th scope="col">Branch access</th>
                    <th scope="col">Status</th>
                    <th scope="col">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {query.data.members.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.name || item.email}</strong>
                        {item.name && <small>{item.email}</small>}
                      </td>
                      <td>{roleName[item.role]}</td>
                      <td>{branchName(item.branchId)}</td>
                      <td>
                        <span
                          className={
                            "ep-pill " + (item.status === "active" ? "ep-good" : "ep-neutral")
                          }
                        >
                          {item.status === "active" ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td>
                        {item.role !== "owner" && (
                          <Button variant="ghost" size="sm" onClick={() => open(item)}>
                            Edit access
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {query.data.invitations.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.email}</strong>
                        <small>Expires {restaurantTime(item.expiresAt)}</small>
                      </td>
                      <td>{roleName[item.role]}</td>
                      <td>{branchName(item.branchId)}</td>
                      <td>
                        <span className="ep-pill ep-warn">
                          {new Date(item.expiresAt) > new Date() ? "Invited" : "Expired"}
                        </span>
                      </td>
                      <td>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          onClick={() => void revoke(item.id)}
                        >
                          Revoke invitation
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )
      )}
      <Dialog
        open={Boolean(edit)}
        onOpenChange={(open) => {
          if (!open) setEdit(null);
        }}
      >
        <DialogContent className="ep ep-dialog">
          <DialogHeader>
            <DialogTitle>{member ? "Edit manager access" : "Invite a manager"}</DialogTitle>
            <DialogDescription>
              {member?.email ?? "Create a private invitation link for the manager’s work email."}
            </DialogDescription>
          </DialogHeader>
          <form className="ep-form" onSubmit={(event) => void save(event)}>
            {!member && (
              <label>
                Work email
                <input name="email" type="email" maxLength={254} required />
              </label>
            )}
            <label>
              Role
              <select value={role} onChange={(event) => setRole(event.target.value as ManagerRole)}>
                <option value="general_manager">Restaurant manager</option>
                <option value="viewer" disabled={!branches.length}>
                  Branch manager
                </option>
              </select>
            </label>
            {role === "viewer" && (
              <label>
                Assigned branch
                <select name="branch" defaultValue={member?.branchId ?? ""} required>
                  <option value="" disabled>
                    Select a branch
                  </option>
                  {branches.map((branch) => (
                    <option value={branch.id} key={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {member && (
              <label>
                Access status
                <select name="status" defaultValue={member.status}>
                  <option value="active">Active</option>
                  <option value="suspended">Inactive</option>
                </select>
              </label>
            )}
            {error != null && <Problem error={error} />}
            <DialogFooter>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving…" : member ? "Save changes" : "Create invitation"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(link)}
        onOpenChange={(open) => {
          if (!open) setLink("");
        }}
      >
        <DialogContent className="ep ep-dialog">
          <DialogHeader>
            <DialogTitle>Invitation link</DialogTitle>
            <DialogDescription>
              Share this link privately with the invited manager. It expires in seven days.
            </DialogDescription>
          </DialogHeader>
          <label className="ep-form">
            Invitation link
            <input readOnly value={link} onFocus={(event) => event.target.select()} />
          </label>
          <DialogFooter>
            <Button
              onClick={() =>
                void navigator.clipboard
                  .writeText(link)
                  .then(() => setCopied(true))
                  .catch(() => setCopied(false))
              }
            >
              <Clipboard />
              {copied ? "Copied" : "Copy link"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function StaffOperations({ refreshContext }: { refreshContext: () => Promise<unknown> }) {
  const [selected, setSelected] = useState<Registration | null>(null);
  const queue = useQuery({
    queryKey: ["restaurant", "registrations"],
    queryFn: async () =>
      (await restaurantRpc("restaurant_registrations", {})) as unknown as Registration[],
  });
  return (
    <>
      <header className="ep-page-heading ep-heading">
        <div>
          <h1>Restaurant registrations</h1>
          <p>Review restaurant details and activate workspace access.</p>
        </div>
      </header>
      {queue.error && <Problem error={queue.error} />}
      {queue.isPending ? (
        <p role="status">Loading registrations…</p>
      ) : (
        <section className="ep-card ep-table-card">
          {queue.data?.length ? (
            <div className="ep-table-scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Restaurant</th>
                    <th scope="col">Owner</th>
                    <th scope="col">Submitted</th>
                    <th scope="col">Status</th>
                    <th scope="col">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {queue.data.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.name}</strong>
                      </td>
                      <td>
                        {item.ownerName || item.email}
                        {item.ownerName && <small>{item.email}</small>}
                      </td>
                      <td>{restaurantTime(item.createdAt)}</td>
                      <td>
                        <span className={"ep-pill " + (item.activatedAt ? "ep-good" : "ep-warn")}>
                          {item.activatedAt ? "Active" : "Pending activation"}
                        </span>
                      </td>
                      <td>
                        <Button variant="outline" size="sm" onClick={() => setSelected(item)}>
                          {item.activatedAt ? "Evidence source" : "Review registration"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="ep-empty">No restaurant registrations yet.</div>
          )}
        </section>
      )}
      {selected && (
        <StaffReview
          item={selected}
          close={() => setSelected(null)}
          onActivated={async () => {
            await Promise.all([queue.refetch(), refreshContext()]);
            setSelected(null);
          }}
        />
      )}
    </>
  );
}

function StaffReview({
  item,
  close,
  onActivated,
}: {
  item: Registration;
  close: () => void;
  onActivated: () => Promise<void>;
}) {
  const source = useQuery({
    queryKey: ["restaurant", "source", item.id],
    enabled: Boolean(item.activatedAt),
    queryFn: async () =>
      (await restaurantRpc("restaurant_source", {
        p_workspace: item.id,
      })) as unknown as Source | null,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [tab, setTab] = useState(
    new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Riyadh",
      year: "numeric",
      month: "2-digit",
    }).format(new Date()),
  );
  const [page, setPage] = useState<SyncPage | null>(null);
  const [total, setTotal] = useState({ imported: 0, skipped: 0 });

  async function activate() {
    setError(null);
    setBusy(true);
    try {
      await restaurantRpc("restaurant_activate", { p_workspace: item.id });
      await onActivated();
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }

  async function configure(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setError(null);
    setBusy(true);
    try {
      await restaurantRpc("restaurant_connect_source", {
        p_workspace: item.id,
        p_sheet: String(fields.get("sheet")).trim(),
        p_folder: String(fields.get("folder")).trim(),
        p_time_zone: String(fields.get("zone")).trim(),
      });
      await source.refetch();
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }

  async function sync() {
    setError(null);
    setBusy(true);
    const start = page?.nextRow ?? 2;
    try {
      let nextRow: number | null = start;
      let imported = start === 2 ? 0 : total.imported;
      let skipped = start === 2 ? 0 : total.skipped;
      // Bound the browser's work per action and keep the last successful page for retries.
      for (let count = 0; count < 10 && nextRow !== null; count++) {
        const result: SyncPage = await evidenceFunction<SyncPage>({
          action: "sync",
          workspace: item.id,
          tab,
          startRow: nextRow,
        });
        nextRow = result.nextRow;
        imported += result.imported;
        skipped += result.skipped;
        setPage(result);
        setTotal({ imported, skipped });
      }
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="ep ep-dialog">
        <DialogHeader>
          <DialogTitle>
            {item.activatedAt ? "Evidence source" : "Review restaurant registration"}
          </DialogTitle>
          <DialogDescription>
            {item.name} · {item.email}
          </DialogDescription>
        </DialogHeader>
        {item.activatedAt ? (
          <>
            {source.error && <Problem error={source.error} />}
            {source.isPending ? (
              <p role="status">Loading source…</p>
            ) : (
              !source.error && (
                <form
                  key={source.data?.sheetId ?? "new"}
                  className="ep-form"
                  onSubmit={(event) => void configure(event)}
                >
                  <label>
                    Google spreadsheet ID
                    <input
                      name="sheet"
                      defaultValue={source.data?.sheetId}
                      readOnly={Boolean(source.data)}
                      required
                    />
                  </label>
                  <label>
                    Google Drive evidence folder ID
                    <input
                      name="folder"
                      defaultValue={source.data?.folderId}
                      readOnly={Boolean(source.data)}
                      required
                    />
                  </label>
                  <label>
                    Source timestamp time zone
                    <input
                      name="zone"
                      defaultValue={source.data?.timeZone ?? "Asia/Riyadh"}
                      required
                    />
                  </label>
                  <Button type="submit" disabled={busy}>
                    Save evidence source
                  </Button>
                </form>
              )
            )}
            {source.data && (
              <form
                className="ep-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void sync();
                }}
              >
                <label>
                  Workbook tab
                  <input
                    value={tab}
                    onChange={(event) => {
                      setTab(event.target.value);
                      setPage(null);
                      setTotal({ imported: 0, skipped: 0 });
                    }}
                    list="restaurant-evidence-tabs"
                    placeholder="YYYY-MM or case tab"
                    required
                  />
                  <datalist id="restaurant-evidence-tabs">
                    <option value="Keeta Cases" />
                    <option value="Jahez Cases" />
                    <option value="HungerStation Cases" />
                    <option value="Appeals" />
                  </datalist>
                </label>
                <Button type="submit" variant="outline" disabled={busy}>
                  {busy ? "Syncing…" : page?.nextRow ? "Continue sync" : "Sync tab"}
                </Button>
                {page && (
                  <p className="ep-muted" role="status">
                    {total.imported} records processed · {total.skipped} skipped
                    {page.nextRow ? " · More rows available" : ""}
                  </p>
                )}
              </form>
            )}
          </>
        ) : (
          <>
            <dl className="ep-info">
              <div>
                <dt>Restaurant</dt>
                <dd>{item.name}</dd>
              </div>
              <div>
                <dt>Workspace owner</dt>
                <dd>{item.ownerName || item.email}</dd>
              </div>
            </dl>
            <DialogFooter>
              <Button disabled={busy} onClick={() => void activate()}>
                <ShieldCheck />
                {busy ? "Activating…" : "Activate restaurant"}
              </Button>
            </DialogFooter>
          </>
        )}
        {error != null && <Problem error={error} />}
      </DialogContent>
    </Dialog>
  );
}
