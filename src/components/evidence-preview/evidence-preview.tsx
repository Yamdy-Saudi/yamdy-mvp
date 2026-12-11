import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Camera,
  Check,
  ChevronRight,
  ClipboardList,
  Clock3,
  FileText,
  LogOut,
  PlayCircle,
  ShieldCheck,
  Users,
} from "lucide-react";
import { BrandMark } from "../yamdy-shell";
import { Button } from "../ui/button";
import { AccessScreen, TeamScreen } from "./people";
import { ClaimsScreen, OrdersScreen } from "./records";
import { BranchesScreen } from "./branches";
import {
  claims,
  orders,
  sampleBranches,
  team,
  type Member,
  type RestaurantBranch,
  type Role,
} from "./fixtures";

type View =
  "register" | "signin" | "status" | "activate" | "orders" | "claims" | "team" | "branches";
const demoRestaurant = "Saffron Kitchen";

export function EvidencePreview() {
  const [view, setView] = useState<View>("orders");
  const [restaurant, setRestaurant] = useState(demoRestaurant);
  const [owner, setOwner] = useState({ name: "Noura Saleh", email: "noura@example.com" });
  const [active, setActive] = useState(true);
  const [role, setRole] = useState<Role>("Owner");
  const [branch, setBranch] = useState("");
  const [branches, setBranches] = useState<RestaurantBranch[]>(sampleBranches);
  const [members, setMembers] = useState<Member[]>(team);
  const [sampleWorkspace, setSampleWorkspace] = useState(true);
  const [relatedOrder, setRelatedOrder] = useState("");

  function show(next: View) {
    setView(next);
    window.scrollTo(0, 0);
  }

  function start() {
    setActive(false);
    setRole("Owner");
    setRestaurant(demoRestaurant);
    setOwner({ name: "Noura Saleh", email: "noura@example.com" });
    setRelatedOrder("");
    show("register");
  }

  function signIn(nextRole: Role, nextBranch: string) {
    setRole(nextRole);
    setBranch(nextBranch);
    setRelatedOrder("");
    show(active ? workspaceEntry(nextRole) : "status");
  }

  function workspaceEntry(nextRole: Role): View {
    return nextRole === "Owner" && !branches.length ? "branches" : "orders";
  }

  const branchNames = branches.map((item) => item.name);
  const allowedBranches = role === "Branch manager" ? [branch] : branchNames;
  const visibleOrders = sampleWorkspace ? orders : [];
  const visibleClaims = sampleWorkspace ? claims : [];
  const demoBadge = (
    <span className="ep-demo">
      <i /> Design preview
    </span>
  );
  const inWorkspace =
    view === "orders" || view === "claims" || view === "team" || view === "branches";

  if (!inWorkspace) {
    return (
      <div className="ep ep-access">
        <header className="ep-public-bar">
          <BrandMark />
          <div className="ep-toolbar">
            {demoBadge}
            <Button
              variant="ghost"
              onClick={() => {
                setActive(true);
                setSampleWorkspace(true);
                setRestaurant(demoRestaurant);
                setOwner({ name: "Noura Saleh", email: "noura@example.com" });
                setBranches(sampleBranches);
                setMembers(team);
                setRole("Owner");
                setRelatedOrder("");
                show("orders");
              }}
            >
              Sample dashboard <ArrowRight />
            </Button>
          </div>
        </header>

        {view === "register" || view === "signin" ? (
          <AccessScreen
            mode={view}
            branches={branchNames}
            ownerEmail={owner.email}
            onChangeMode={show}
            onSignIn={signIn}
            onRegister={(name, contact) => {
              setRestaurant(name);
              setOwner(contact);
              setBranches([]);
              setMembers([{ ...contact, role: "Owner", status: "Active" }]);
              setSampleWorkspace(false);
              setActive(false);
              setRole("Owner");
              show("status");
            }}
          />
        ) : (
          <main className="ep-status-page">
            <Button variant="ghost" onClick={() => show(view === "activate" ? "status" : "signin")}>
              <ArrowLeft /> {view === "activate" ? "Registration status" : "Back to sign in"}
            </Button>
            <section className="ep-card ep-status-card">
              <span className="ep-icon ep-large-icon">
                {view === "activate" ? <ShieldCheck /> : active ? <Check /> : <Clock3 />}
              </span>
              <div className="ep-heading">
                <h1>
                  {view === "activate" ? "Review restaurant registration" : "Registration status"}
                </h1>
                <p>{restaurant}</p>
              </div>
              <span className={"ep-pill " + (active ? "ep-good" : "ep-warn")}>
                <i /> {active ? "Active" : "Pending activation"}
              </span>
              {view === "activate" ? (
                <>
                  <dl className="ep-info">
                    <div>
                      <dt>Restaurant</dt>
                      <dd>{restaurant}</dd>
                    </div>
                    <div>
                      <dt>Workspace owner</dt>
                      <dd>{owner.name}</dd>
                    </div>
                    <div>
                      <dt>Work email</dt>
                      <dd>{owner.email}</dd>
                    </div>
                  </dl>
                  <p className="ep-muted">
                    Yamdy Operations activates the workspace after reviewing the registration.
                  </p>
                  <Button
                    onClick={() => {
                      setActive(true);
                      show("status");
                    }}
                  >
                    Activate restaurant <ArrowRight />
                  </Button>
                </>
              ) : (
                <>
                  <ol className="ep-progress">
                    <li>
                      <span>
                        <Check size={15} />
                      </span>
                      <div>
                        <strong>Registration received</strong>
                        <small>Workspace request submitted by {owner.name}.</small>
                      </div>
                    </li>
                    <li>
                      <span>{active ? <Check size={15} /> : <Clock3 size={15} />}</span>
                      <div>
                        <strong>Yamdy review</strong>
                        <small>
                          {active
                            ? "Yamdy Operations has activated the restaurant."
                            : "Yamdy Operations is reviewing your registration."}
                        </small>
                      </div>
                    </li>
                    <li>
                      <span>{active ? <Check size={15} /> : <Building2 size={15} />}</span>
                      <div>
                        <strong>Workspace access</strong>
                        <small>
                          {active
                            ? branches.length
                              ? "Your restaurant workspace is ready."
                              : "Your workspace is active. Add your first branch to get started."
                            : "Orders, claims and team access open after activation."}
                        </small>
                      </div>
                    </li>
                  </ol>
                  {active ? (
                    <Button onClick={() => show(workspaceEntry(role))}>
                      {workspaceEntry(role) === "branches" ? "Set up branches" : "Open workspace"}{" "}
                      <ArrowRight />
                    </Button>
                  ) : (
                    <div className="ep-preview-action">
                      <small>Preview control</small>
                      <Button variant="outline" onClick={() => show("activate")}>
                        Switch to Yamdy Operations <ArrowRight />
                      </Button>
                    </div>
                  )}
                </>
              )}
            </section>
          </main>
        )}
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
            <strong>{restaurant}</strong>
            <small>{role}</small>
          </span>
        </div>
        <nav aria-label="Workspace navigation">
          <button
            type="button"
            className={"sidebar-link " + (view === "orders" ? "is-active" : "")}
            aria-current={view === "orders" ? "page" : undefined}
            onClick={() => {
              setRelatedOrder("");
              show("orders");
            }}
          >
            <Camera size={19} /> Orders
          </button>
          <button
            type="button"
            className={"sidebar-link " + (view === "claims" ? "is-active" : "")}
            aria-current={view === "claims" ? "page" : undefined}
            onClick={() => show("claims")}
          >
            <ClipboardList size={19} /> Claims
          </button>
          {role === "Owner" && (
            <>
              <button
                type="button"
                className={"sidebar-link " + (view === "branches" ? "is-active" : "")}
                aria-current={view === "branches" ? "page" : undefined}
                onClick={() => show("branches")}
              >
                <Building2 size={19} /> Branches
              </button>
              <button
                type="button"
                className={"sidebar-link " + (view === "team" ? "is-active" : "")}
                aria-current={view === "team" ? "page" : undefined}
                onClick={() => show("team")}
              >
                <Users size={19} /> Team
              </button>
            </>
          )}
        </nav>
        <div className="ep-sidebar-foot">
          <button type="button" className="sidebar-link" onClick={() => show("status")}>
            <ShieldCheck size={18} /> Registration{" "}
            <span className="ep-registration-status">Active</span>
          </button>
          <button type="button" className="sidebar-link" onClick={() => show("signin")}>
            <LogOut size={18} /> Sign out
          </button>
        </div>
      </aside>

      <div className="ep-workspace">
        <header className="ep-topbar">
          <div className="ep-crumb">
            <span>Workspace</span>
            <ChevronRight size={14} />
            <strong>
              {view[0]?.toUpperCase()}
              {view.slice(1)}
            </strong>
          </div>
          <div className="ep-toolbar">
            {demoBadge}
            <Button variant="outline" size="sm" onClick={start}>
              <PlayCircle /> Start walkthrough
            </Button>
          </div>
        </header>
        <main className="ep-content">
          {view === "orders" && (
            <OrdersScreen
              branches={allowedBranches}
              orders={visibleOrders}
              initialSearch={relatedOrder}
            />
          )}
          {view === "claims" && (
            <ClaimsScreen
              branches={allowedBranches}
              claims={visibleClaims}
              orders={visibleOrders}
              onViewOrder={(id) => {
                setRelatedOrder(id);
                show("orders");
              }}
            />
          )}
          {view === "branches" && (
            <BranchesScreen
              branches={branches}
              onAdd={(item) => setBranches((current) => [...current, item])}
              onOpenOrders={() => {
                setRelatedOrder("");
                show("orders");
              }}
            />
          )}
          {view === "team" && (
            <TeamScreen
              branches={branchNames}
              members={members}
              onSave={(member, previousEmail) =>
                setMembers((current) =>
                  previousEmail
                    ? current.map((item) => (item.email === previousEmail ? member : item))
                    : [...current, member],
                )
              }
            />
          )}
          <footer className="ep-footer">
            <FileText size={14} /> Sample records · All times shown in Riyadh time
          </footer>
        </main>
      </div>
    </div>
  );
}
