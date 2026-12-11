import { useState, type ReactNode } from "react";
import {
  ArrowRight,
  Camera,
  Check,
  ChevronRight,
  CircleAlert,
  ClipboardList,
  Clock3,
  FileText,
  ImageOff,
  Search,
  TriangleAlert,
} from "lucide-react";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";
import { evidenceStatuses, type Claim, type EvidenceStatus, type Order } from "./fixtures";

const statusStyle = {
  OK: { tone: "ep-good", icon: Check, description: "Items visible" },
  "Items mismatch": {
    tone: "ep-warn",
    icon: TriangleAlert,
    description: "Items flagged by Gemini",
  },
  "Needs review": {
    tone: "ep-review",
    icon: CircleAlert,
    description: "Receipt or order ID unclear",
  },
};

function EvidenceStatusPill({ status }: { status: EvidenceStatus }) {
  const { tone, icon: Icon } = statusStyle[status];
  return (
    <span className={"ep-pill " + tone}>
      <Icon size={13} />
      {status}
    </span>
  );
}

function RecordSearch({
  query,
  setQuery,
  placeholder,
  branchList,
  branch,
  setBranch,
  app,
  setApp,
  children,
}: {
  query: string;
  setQuery: (value: string) => void;
  placeholder: string;
  branchList: readonly string[];
  branch: string;
  setBranch: (value: string) => void;
  app: string;
  setApp: (value: string) => void;
  children?: ReactNode;
}) {
  return (
    <div className="ep-filters">
      <label className="ep-search">
        <Search size={17} />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
        />
      </label>
      <select
        aria-label="Branch"
        value={branchList.length === 1 ? branchList[0] : branch}
        onChange={(event) => setBranch(event.target.value)}
        disabled={branchList.length < 2}
      >
        {branchList.length !== 1 && <option value="">All branches</option>}
        {branchList.map((item) => (
          <option key={item}>{item}</option>
        ))}
      </select>
      <select
        aria-label="Delivery app"
        value={app}
        onChange={(event) => setApp(event.target.value)}
      >
        <option value="">All apps</option>
        <option>HungerStation</option>
        <option>Keeta</option>
        <option>Jahez</option>
      </select>
      {children}
    </div>
  );
}

function EmptyResults({
  title,
  description = "Try a different search or clear the filters.",
  onReset,
}: {
  title: string;
  description?: string;
  onReset?: () => void;
}) {
  return (
    <div className="ep-empty">
      <span className="ep-icon">
        <Search />
      </span>
      <strong>{title}</strong>
      <p>{description}</p>
      {onReset && (
        <Button variant="outline" size="sm" onClick={onReset}>
          Clear filters
        </Button>
      )}
    </div>
  );
}

export function OrdersScreen({
  branches,
  orders,
  initialSearch,
}: {
  branches: readonly string[];
  orders: Order[];
  initialSearch: string;
}) {
  const [query, setQuery] = useState(initialSearch);
  const [branch, setBranch] = useState("");
  const [app, setApp] = useState("");
  const [status, setStatus] = useState<EvidenceStatus | "">("");
  const [selected, setSelected] = useState<Order | null>(null);
  const scoped = orders.filter(
    (order) =>
      branches.includes(order.branch) &&
      (!branch || order.branch === branch) &&
      (!app || order.app === app),
  );
  const result = scoped.filter(
    (order) => order.id.includes(query.trim()) && (!status || order.uploads[0].status === status),
  );

  function reset() {
    setQuery("");
    setBranch("");
    setApp("");
    setStatus("");
  }

  return (
    <>
      <header className="ep-page-heading ep-heading">
        <div>
          <h1>Orders</h1>
          <p>Track packing-photo uploads and find the evidence for any order.</p>
        </div>
        <span className="ep-source">
          <Camera size={16} /> Telegram evidence
        </span>
      </header>
      <section className="ep-metrics" aria-label="Latest upload status">
        {evidenceStatuses.map((item) => {
          const { tone, icon: Icon, description } = statusStyle[item];
          return (
            <button
              type="button"
              className="ep-card ep-metric"
              aria-pressed={status === item}
              key={item}
              onClick={() => setStatus(status === item ? "" : item)}
            >
              <div>
                <span className={"ep-icon " + tone}>
                  <Icon size={19} />
                </span>
                <span>{item}</span>
              </div>
              <strong>{scoped.filter((order) => order.uploads[0].status === item).length}</strong>
              <small>{description}</small>
            </button>
          );
        })}
      </section>
      <section className="ep-card ep-table-card">
        <div className="ep-table-heading">
          <div>
            <h2>Order uploads</h2>
            <p>Latest upload status for each order. Open an order to see every submission.</p>
          </div>
        </div>
        <RecordSearch
          query={query}
          setQuery={setQuery}
          placeholder="Search full order ID or 4-digit code"
          branchList={branches}
          branch={branch}
          setBranch={setBranch}
          app={app}
          setApp={setApp}
        >
          <select
            aria-label="Upload status"
            value={status}
            onChange={(event) => setStatus(event.target.value as EvidenceStatus | "")}
          >
            <option value="">All statuses</option>
            {evidenceStatuses.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </RecordSearch>
        {query.trim().length === 4 && result.length > 1 && (
          <p className="ep-search-note">
            This short code matches more than one order. Check the full order ID, app, and branch.
          </p>
        )}
        {result.length ? (
          <div className="ep-table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Order ID</th>
                  <th scope="col">App</th>
                  <th scope="col">Operator branch</th>
                  <th scope="col">Latest upload</th>
                  <th scope="col">Upload status</th>
                  <th scope="col">Evidence</th>
                  <th scope="col">
                    <span className="sr-only">Details</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <button className="ep-text-button ep-id" onClick={() => setSelected(order)}>
                        {order.id}
                      </button>
                      <small>Code {order.id.slice(-4)}</small>
                    </td>
                    <td>
                      <AppPill app={order.app} />
                    </td>
                    <td>{order.branch}</td>
                    <td>{order.uploads[0].time}</td>
                    <td>
                      <EvidenceStatusPill status={order.uploads[0].status} />
                    </td>
                    <td>
                      <span className="ep-evidence-count">
                        {order.uploads[0].expired ? <ImageOff size={15} /> : <Camera size={15} />}
                        {order.uploads[0].expired
                          ? "Expired"
                          : order.uploads.length === 1
                            ? "1 photo"
                            : order.uploads.length + " photos"}
                      </span>
                    </td>
                    <td>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={"Open order " + order.id}
                        onClick={() => setSelected(order)}
                      >
                        <ChevronRight />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : orders.length ? (
          <EmptyResults title="No matching orders" onReset={reset} />
        ) : (
          <EmptyResults
            title="No order uploads yet"
            description="Packing photos will appear here as your branches submit them through Telegram."
          />
        )}
        <div className="ep-table-foot" role="status">
          {result.length} {result.length === 1 ? "order" : "orders"}
        </div>
      </section>
      {selected && <OrderDetail order={selected} onClose={() => setSelected(null)} />}
    </>
  );
}

function AppPill({ app }: { app: Order["app"] }) {
  return (
    <span className={"ep-app ep-app-" + app.toLowerCase()}>
      <i />
      {app}
    </span>
  );
}

function OrderDetail({ order, onClose }: { order: Order; onClose: () => void }) {
  const [selected, setSelected] = useState(0);
  const [asset, setAsset] = useState<"photo" | "receipt">("photo");
  const upload = order.uploads[selected] ?? order.uploads[0];
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="ep ep-dialog ep-order-dialog">
        <DialogHeader>
          <DialogTitle>Order {order.id}</DialogTitle>
          <DialogDescription>
            {order.app} · {order.branch} · Short code {order.id.slice(-4)}
          </DialogDescription>
        </DialogHeader>
        <div className="ep-detail-grid">
          <section>
            <div className="ep-asset-tabs" aria-label="Evidence type">
              <Button
                variant={asset === "photo" ? "secondary" : "ghost"}
                size="sm"
                aria-pressed={asset === "photo"}
                onClick={() => setAsset("photo")}
              >
                <Camera />
                Packing photo
              </Button>
              <Button
                variant={asset === "receipt" ? "secondary" : "ghost"}
                size="sm"
                aria-pressed={asset === "receipt"}
                onClick={() => setAsset("receipt")}
              >
                <FileText />
                Receipt crop
              </Button>
            </div>
            <div className="ep-evidence-frame">
              {upload.expired ? (
                <div>
                  <ImageOff />
                  <strong>Photo deleted (retention)</strong>
                  <small>The upload record is still available.</small>
                </div>
              ) : asset === "photo" && upload.samplePhoto ? (
                <figure>
                  <img
                    src="/workflow-preview/packing-photo.png"
                    alt="Fictional packing photo showing a meal box, fries, a drink and a receipt"
                  />
                  <figcaption>Illustrative packing photo</figcaption>
                </figure>
              ) : asset === "receipt" && upload.crop ? (
                <div className="ep-receipt">
                  <strong>Sample receipt</strong>
                  <small>{order.id}</small>
                  {order.items.map((item) => (
                    <span key={item}>{item}</span>
                  ))}
                </div>
              ) : (
                <div>
                  <ImageOff />
                  <strong>
                    {asset === "receipt"
                      ? "Receipt crop unavailable"
                      : "Photo omitted in this preview"}
                  </strong>
                </div>
              )}
            </div>
          </section>
          <section className="ep-detail-copy">
            <h3>Submission details</h3>
            <EvidenceStatusPill status={upload.status} />
            <dl className="ep-info">
              <div>
                <dt>Received</dt>
                <dd>{upload.time}</dd>
              </div>
              <div>
                <dt>Snapshot uploaded by</dt>
                <dd>{upload.operator || "Not recorded"}</dd>
              </div>
              <div>
                <dt>Operator branch</dt>
                <dd>{order.branch}</dd>
              </div>
              <div>
                <dt>Receipt branch</dt>
                <dd>{order.receiptBranch ?? "Not read"}</dd>
              </div>
              <div>
                <dt>Photo quality</dt>
                <dd>{upload.quality}</dd>
              </div>
            </dl>
            <h3>Items on receipt</h3>
            <ul>
              {order.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <h3>Gemini notes</h3>
            <p>{upload.note}</p>
          </section>
        </div>
        <section className="ep-submissions">
          <h3>Upload history</h3>
          {order.uploads.map((item, index) => (
            <button
              type="button"
              key={item.time}
              aria-pressed={index === selected}
              onClick={() => {
                setSelected(index);
                setAsset("photo");
              }}
            >
              <span>
                <Clock3 size={15} />
                {item.time}
                <span className="ep-upload-operator">
                  {item.operator || "Operator not recorded"}
                </span>
                {index === 0 && <small>Latest</small>}
              </span>
              <EvidenceStatusPill status={item.status} />
            </button>
          ))}
        </section>
      </DialogContent>
    </Dialog>
  );
}

export function ClaimsScreen({
  branches,
  claims,
  orders,
  onViewOrder,
}: {
  branches: readonly string[];
  claims: Claim[];
  orders: Order[];
  onViewOrder: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [branch, setBranch] = useState("");
  const [app, setApp] = useState("");
  const [selected, setSelected] = useState<Claim | null>(null);
  const terms = query.trim().toLowerCase();
  const result = claims.filter(
    (claim) =>
      branches.includes(claim.branch) &&
      (!branch || claim.branch === branch) &&
      (!app || claim.app === app) &&
      [claim.id, claim.orderId, claim.reason].some((value) => value.toLowerCase().includes(terms)),
  );
  const linked =
    selected &&
    orders.find(
      (order) =>
        order.id === selected.orderId &&
        order.app === selected.app &&
        order.branch === selected.branch,
    );

  return (
    <>
      <header className="ep-page-heading ep-heading">
        <div>
          <h1>Claims</h1>
          <p>Look up delivery-platform claims and view the packing evidence for the order.</p>
        </div>
        <span className="ep-source">
          <ClipboardList size={16} /> View only
        </span>
      </header>
      <section className="ep-card ep-table-card">
        <div className="ep-table-heading">
          <h2>Claim records</h2>
          <p>Sample cases illustrate how platform status and linked orders could appear.</p>
        </div>
        <RecordSearch
          query={query}
          setQuery={setQuery}
          placeholder="Search claim ID, order ID, or issue"
          branchList={branches}
          branch={branch}
          setBranch={setBranch}
          app={app}
          setApp={setApp}
        />
        {result.length ? (
          <div className="ep-table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Claim</th>
                  <th scope="col">App</th>
                  <th scope="col">Branch</th>
                  <th scope="col">Reported</th>
                  <th scope="col">Claim status</th>
                  <th scope="col">Charge</th>
                  <th scope="col">
                    <span className="sr-only">Details</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {result.map((claim) => (
                  <tr key={claim.id}>
                    <td>
                      <button className="ep-text-button" onClick={() => setSelected(claim)}>
                        {claim.id}
                      </button>
                      <small>{claim.reason}</small>
                    </td>
                    <td>
                      <AppPill app={claim.app} />
                    </td>
                    <td>{claim.branch}</td>
                    <td>{claim.reported}</td>
                    <td>
                      <ClaimStatus status={claim.status} />
                    </td>
                    <td>{claim.charge}</td>
                    <td>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={"Open claim " + claim.id}
                        onClick={() => setSelected(claim)}
                      >
                        <ChevronRight />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : claims.length ? (
          <EmptyResults
            title="No matching claims"
            onReset={() => {
              setQuery("");
              setBranch("");
              setApp("");
            }}
          />
        ) : (
          <EmptyResults
            title="No claims yet"
            description="Claim records will appear here when available for your branches."
          />
        )}
        <div className="ep-table-foot" role="status">
          {result.length} {result.length === 1 ? "claim" : "claims"}
        </div>
      </section>
      {selected && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setSelected(null);
          }}
        >
          <DialogContent className="ep ep-dialog">
            <DialogHeader>
              <DialogTitle>Claim {selected.id}</DialogTitle>
              <DialogDescription>
                {selected.app} · {selected.branch}
              </DialogDescription>
            </DialogHeader>
            <div className="ep-detail-copy">
              <ClaimStatus status={selected.status} />
              <dl className="ep-info">
                <div>
                  <dt>Reported issue</dt>
                  <dd>{selected.reason}</dd>
                </div>
                <div>
                  <dt>Reported at</dt>
                  <dd>{selected.reported}</dd>
                </div>
                <div>
                  <dt>Restaurant charge</dt>
                  <dd>{selected.charge}</dd>
                </div>
                <div>
                  <dt>Order ID</dt>
                  <dd>{selected.orderId}</dd>
                </div>
              </dl>
              <p>{selected.summary}</p>
            </div>
            {linked ? (
              <Button onClick={() => onViewOrder(linked.id)}>
                Find order evidence <ArrowRight />
              </Button>
            ) : (
              <p className="ep-muted">No linked order evidence is available.</p>
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

function ClaimStatus({ status }: { status: Claim["status"] }) {
  const tone =
    status === "Open" ? "ep-warn" : status === "Appeal in review" ? "ep-review" : "ep-neutral";
  return (
    <span className={"ep-pill " + tone}>
      <i />
      {status}
    </span>
  );
}
