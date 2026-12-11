import { useEffect, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Building2,
  Camera,
  Check,
  ChevronRight,
  ClipboardList,
  Clock3,
  LogOut,
  ShieldCheck,
  Users,
} from "lucide-react";
import { BrandMark } from "../yamdy-shell";
import { Button } from "../ui/button";
import {
  RESTAURANT_AUTH_RETURN,
  RESTAURANT_INVITE,
  restaurantClient,
  restaurantRpc,
  type Branch,
  type RestaurantContext,
  type RestaurantWorkspace,
} from "../../lib/restaurant-operations";
import { AccountScreen } from "./account";
import { Problem, RestaurantBranches, RestaurantTeam, StaffOperations } from "./management";
import { RestaurantEvidence } from "./evidence";

type View = "Orders" | "Claims" | "Branches" | "Team" | "Registration" | "Operations";
const navigation = [
  ["Orders", Camera],
  ["Claims", ClipboardList],
  ["Branches", Building2],
  ["Team", Users],
  ["Registration", ShieldCheck],
  ["Operations", ShieldCheck],
] as const;
const roleName = {
  owner: "Owner",
  general_manager: "Restaurant manager",
  viewer: "Branch manager",
};

export function RestaurantOperations() {
  const [session, setSession] = useState<Session | null | undefined>();
  const [authError, setAuthError] = useState<unknown>(null);
  const [invitation, setInvitation] = useState("");
  const cache = useQueryClient();

  useEffect(() => {
    const fragment = new URLSearchParams(location.hash.slice(1));
    const token = fragment.get("invite");
    if (token) {
      sessionStorage.setItem(RESTAURANT_INVITE, token);
      history.replaceState(history.state, "", location.pathname + location.search);
    }
    const savedInvitation = sessionStorage.getItem(RESTAURANT_INVITE);
    if (savedInvitation) setInvitation(savedInvitation);
    try {
      const client = restaurantClient();
      let active = true;
      let lastUser: string | null = null;
      const {
        data: { subscription },
      } = client.auth.onAuthStateChange((_event, next) => {
        if (!active) return;
        const user = next?.user.id ?? null;
        if (lastUser !== user) cache.removeQueries({ queryKey: ["restaurant"] });
        lastUser = user;
        setSession(next);
      });
      return () => {
        active = false;
        subscription.unsubscribe();
      };
    } catch (error) {
      setAuthError(error);
      return undefined;
    }
  }, [cache]);

  function clearInvite() {
    sessionStorage.removeItem(RESTAURANT_INVITE);
    setInvitation("");
  }

  return (
    <>
      {authError ? (
        <div className="ep ep-access">
          <PublicBar />
          <main className="ep-status-page">
            <Problem error={authError} />
          </main>
        </div>
      ) : session === undefined ? (
        <div className="loading-state" role="status">
          Loading Yamdy…
        </div>
      ) : session ? (
        <SignedIn
          key={session.user.id}
          session={session}
          invitation={invitation}
          clearInvite={clearInvite}
        />
      ) : (
        <div className="ep ep-access">
          <PublicBar />
          <AccountScreen key={String(Boolean(invitation))} hasInvite={Boolean(invitation)} />
        </div>
      )}
    </>
  );
}

function PublicBar({ onSignOut }: { onSignOut?: () => void }) {
  return (
    <header className="ep-public-bar">
      <BrandMark />
      {onSignOut && (
        <Button variant="ghost" onClick={onSignOut}>
          <LogOut /> Sign out
        </Button>
      )}
    </header>
  );
}

function SignedIn({
  session,
  invitation,
  clearInvite,
}: {
  session: Session;
  invitation: string;
  clearInvite: () => void;
}) {
  const [chosen, setChosen] = useState("");
  const [view, setView] = useState<View | null>(null);
  const [notice, setNotice] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const context = useQuery({
    queryKey: ["restaurant", "context", session.user.id],
    queryFn: async () => {
      const metadata = session.user.user_metadata;
      const name: unknown = metadata["restaurant_name"];
      const id: unknown = metadata["restaurant_request_id"];
      if (
        typeof name === "string" &&
        name.trim().length >= 2 &&
        name.trim().length <= 120 &&
        typeof id === "string" &&
        /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)
      ) {
        await restaurantRpc("restaurant_register", { p_name: name, p_request_id: id });
      }
      return (await restaurantRpc("restaurant_context", {})) as unknown as RestaurantContext;
    },
  });
  const workspace =
    context.data?.workspaces.find((item) => item.id === chosen) ?? context.data?.workspaces[0];
  const branches = useQuery({
    queryKey: ["restaurant", "branches", workspace?.id],
    enabled: Boolean(workspace?.activatedAt),
    queryFn: async () =>
      (await restaurantRpc("restaurant_branches", {
        p_workspace: workspace!.id,
      })) as unknown as Branch[],
  });
  const owner = workspace?.role === "owner";
  const active = Boolean(workspace?.activatedAt);
  const canOperate = context.data?.isStaff;
  const initialView: View = !workspace
    ? "Operations"
    : !active
      ? "Registration"
      : owner && branches.data?.length === 0
        ? "Branches"
        : "Orders";
  const current = view ?? initialView;

  function changeWorkspace(id: string) {
    setChosen(id);
    setView(null);
  }

  async function signOut() {
    setNotice(null);
    const { error } = await restaurantClient().auth.signOut();
    if (error) setNotice(error);
    else sessionStorage.removeItem(RESTAURANT_AUTH_RETURN);
  }

  async function accept() {
    setBusy(true);
    setNotice(null);
    try {
      const workspace = await restaurantRpc("restaurant_accept_invite", { p_token: invitation });
      clearInvite();
      changeWorkspace(workspace as string);
      await context.refetch();
    } catch (error) {
      setNotice(error);
    } finally {
      setBusy(false);
    }
  }

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setNotice(null);
    try {
      const workspace = await restaurantRpc("restaurant_register", {
        p_name: String(data.get("restaurant")),
        p_request_id: requestId,
      });
      changeWorkspace(workspace as string);
      await context.refetch();
    } catch (error) {
      setNotice(error);
    } finally {
      setBusy(false);
    }
  }

  if (invitation || context.isPending || context.error || (!workspace && !canOperate)) {
    return (
      <div className="ep ep-access">
        <PublicBar onSignOut={() => void signOut()} />
        <main className="ep-status-page">
          <section className="ep-card ep-status-card">
            {notice != null && <Problem error={notice} />}
            {invitation ? (
              <>
                <span className="ep-icon ep-large-icon">
                  <Users />
                </span>
                <div className="ep-heading">
                  <h1>Accept your invitation</h1>
                  <p>Signed in as {session.user.email}</p>
                </div>
                <Button disabled={busy} onClick={() => void accept()}>
                  {busy ? "Accepting…" : "Accept invitation"} <ArrowRight />
                </Button>
                <Button variant="ghost" onClick={clearInvite}>
                  Continue without this invitation
                </Button>
              </>
            ) : context.error ? (
              <>
                <Problem error={context.error} />
                <Button variant="outline" onClick={() => void context.refetch()}>
                  Retry
                </Button>
              </>
            ) : context.isPending ? (
              <p role="status">Loading workspace…</p>
            ) : (
              <>
                <div className="ep-heading">
                  <h1>Register your restaurant</h1>
                  <p>Signed in as {session.user.email}</p>
                </div>
                <form className="ep-form" onSubmit={(event) => void register(event)}>
                  <label>
                    Restaurant name
                    <input name="restaurant" minLength={2} maxLength={120} required />
                  </label>
                  <Button type="submit" disabled={busy}>
                    {busy ? "Submitting…" : "Submit registration"} <ArrowRight />
                  </Button>
                </form>
              </>
            )}
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="ep ep-shell">
      <aside className="app-sidebar ep-sidebar">
        <BrandMark />
        <div className="workspace-switcher">
          <span className="workspace-switcher__icon">
            <Building2 size={18} />
          </span>
          <span>
            <strong>{workspace?.name ?? "Yamdy Operations"}</strong>
            <small>{workspace ? roleName[workspace.role] : "Yamdy staff"}</small>
          </span>
        </div>
        <nav aria-label="Workspace navigation">
          {navigation
            .filter(([item]) =>
              item === "Operations"
                ? canOperate
                : item === "Registration"
                  ? Boolean(workspace)
                  : active && ((item !== "Team" && item !== "Branches") || owner),
            )
            .map(([item, Icon]) => (
              <button
                type="button"
                className={"sidebar-link " + (current === item ? "is-active" : "")}
                aria-current={current === item ? "page" : undefined}
                key={item}
                onClick={() => setView(item)}
              >
                <Icon size={19} /> {item}
                {item === "Registration" && (
                  <span className="ep-registration-status">{active ? "Active" : "Pending"}</span>
                )}
              </button>
            ))}
        </nav>
        <div className="ep-sidebar-foot">
          <button type="button" className="sidebar-link" onClick={() => void signOut()}>
            <LogOut size={18} /> Sign out
          </button>
        </div>
      </aside>
      <div className="ep-workspace">
        <header className="ep-topbar">
          <div className="ep-crumb">
            <span>Workspace</span>
            <ChevronRight size={14} />
            <strong>{current}</strong>
          </div>
          {(context.data?.workspaces.length ?? 0) > 1 && (
            <select
              aria-label="Restaurant"
              value={workspace?.id}
              onChange={(event) => changeWorkspace(event.target.value)}
            >
              {context.data?.workspaces.map((item) => (
                <option value={item.id} key={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          )}
        </header>
        <main className="ep-content">
          {notice != null && <Problem error={notice} />}
          {current === "Operations" && canOperate && (
            <StaffOperations refreshContext={context.refetch} />
          )}
          {current === "Registration" && workspace && (
            <RegistrationStatus
              workspace={workspace}
              refreshing={context.isFetching}
              onRefresh={() => {
                setView("Registration");
                void context.refetch();
              }}
              onOpen={() => setView(initialView)}
              hasBranches={Boolean(branches.data?.length)}
            />
          )}
          {active &&
            current !== "Registration" &&
            current !== "Operations" &&
            (branches.error ? (
              <Problem error={branches.error} />
            ) : !workspace || !branches.data ? (
              <p role="status">Loading branches…</p>
            ) : (
              <>
                {(current === "Orders" || current === "Claims") && (
                  <RestaurantEvidence
                    key={workspace.id + current}
                    workspace={workspace.id}
                    branches={branches.data}
                    view={current === "Orders" ? "orders" : "claims"}
                  />
                )}
                {current === "Branches" && owner && (
                  <RestaurantBranches
                    key={workspace.id}
                    workspace={workspace.id}
                    branches={branches.data}
                    reload={() => {
                      setView("Branches");
                      return branches.refetch();
                    }}
                    onOrders={() => setView("Orders")}
                  />
                )}
                {current === "Team" && owner && (
                  <RestaurantTeam
                    key={workspace.id}
                    workspace={workspace.id}
                    branches={branches.data}
                  />
                )}
              </>
            ))}
          <footer className="ep-footer">All times shown in Riyadh time</footer>
        </main>
      </div>
    </div>
  );
}

function RegistrationStatus({
  workspace,
  refreshing,
  hasBranches,
  onRefresh,
  onOpen,
}: {
  workspace: RestaurantWorkspace;
  refreshing: boolean;
  hasBranches: boolean;
  onRefresh: () => void;
  onOpen: () => void;
}) {
  const active = Boolean(workspace.activatedAt);
  return (
    <section className="ep-card ep-status-card">
      <span className="ep-icon ep-large-icon">{active ? <Check /> : <Clock3 />}</span>
      <div className="ep-heading">
        <h1>Registration status</h1>
        <p>{workspace.name}</p>
      </div>
      <span className={"ep-pill " + (active ? "ep-good" : "ep-warn")}>
        <i />
        {active ? "Active" : "Pending activation"}
      </span>
      <ol className="ep-progress">
        <li>
          <span>
            <Check size={15} />
          </span>
          <div>
            <strong>Registration received</strong>
            <small>Your restaurant details have been submitted.</small>
          </div>
        </li>
        <li>
          <span>{active ? <Check size={15} /> : <Clock3 size={15} />}</span>
          <div>
            <strong>Yamdy review</strong>
            <small>
              {active
                ? "Yamdy Operations has activated this restaurant."
                : "Yamdy Operations is reviewing your registration."}
            </small>
          </div>
        </li>
        <li>
          <span>
            <Building2 size={15} />
          </span>
          <div>
            <strong>Workspace access</strong>
            <small>
              {active
                ? "Your restaurant workspace is ready."
                : "Workspace access opens after activation."}
            </small>
          </div>
        </li>
      </ol>
      {active ? (
        <Button onClick={onOpen}>
          {workspace.role === "owner" && !hasBranches ? "Set up branches" : "Open workspace"}{" "}
          <ArrowRight />
        </Button>
      ) : (
        <Button variant="outline" disabled={refreshing} onClick={onRefresh}>
          {refreshing ? "Checking…" : "Refresh status"}
        </Button>
      )}
    </section>
  );
}
