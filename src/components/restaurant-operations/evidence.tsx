import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Camera,
  Check,
  ChevronLeft,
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
import {
  evidenceFunction,
  restaurantRpc,
  restaurantTime,
  uploadStatuses,
  type Branch,
  type Claim,
  type OrderDetails,
  type OrderResults,
  type Upload,
  type UploadStatus,
} from "../../lib/restaurant-operations";
import { Problem } from "./management";

const pageSize = 50;
const apps = ["HungerStation", "Keeta", "Jahez", "Unknown"];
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

function UploadPill({ status }: { status: UploadStatus }) {
  const { tone, icon: Icon } = statusStyle[status];
  return (
    <span className={"ep-pill " + tone}>
      <Icon size={13} />
      {status}
    </span>
  );
}

export function RestaurantEvidence({
  workspace,
  branches,
  view,
}: {
  workspace: string;
  branches: Branch[];
  view: "orders" | "claims";
}) {
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [branch, setBranch] = useState("");
  const [app, setApp] = useState("");
  const [status, setStatus] = useState<UploadStatus | "">("");
  const [offset, setOffset] = useState(0);
  const [upload, setUpload] = useState<string | null>(null);
  const [claim, setClaim] = useState<Claim | null>(null);
  const orders = view === "orders";
  const args = {
    p_workspace: workspace,
    p_q: search,
    p_branch: branch || null,
    p_app: app || null,
    p_offset: offset,
  };
  const orderQuery = useQuery({
    queryKey: ["restaurant", "orders", args, status],
    enabled: orders,
    queryFn: async () =>
      (await restaurantRpc("restaurant_search_orders", {
        ...args,
        p_status: status || null,
      })) as unknown as OrderResults,
  });
  const claimQuery = useQuery({
    queryKey: ["restaurant", "claims", args],
    enabled: !orders,
    queryFn: async () =>
      (await restaurantRpc("restaurant_search_claims", args)) as unknown as Claim[],
  });
  const query = orders ? orderQuery : claimQuery;
  const rows = orders ? (orderQuery.data?.rows ?? []) : (claimQuery.data ?? []);
  const counts = orderQuery.data?.counts ?? {};
  const filters = Boolean(search || branch || app || status);

  function reset() {
    setQ("");
    setSearch("");
    setBranch("");
    setApp("");
    setStatus("");
    setOffset(0);
  }

  return (
    <>
      <header className="ep-page-heading ep-heading">
        <div>
          <h1>{orders ? "Orders" : "Claims"}</h1>
          <p>
            {orders
              ? "Track packing-photo uploads and find the evidence for an order."
              : "Look up delivery-platform claims and view the related packing evidence."}
          </p>
        </div>
        <span className="ep-source">
          {orders ? <Camera size={16} /> : <ClipboardList size={16} />}
          {orders ? "Telegram evidence" : "View only"}
        </span>
      </header>
      {orders && (
        <section className="ep-metrics" aria-label="Latest upload status">
          {uploadStatuses.map((item) => {
            const { tone, icon: Icon, description } = statusStyle[item];
            return (
              <button
                type="button"
                className="ep-card ep-metric"
                aria-pressed={status === item}
                key={item}
                onClick={() => {
                  setStatus(status === item ? "" : item);
                  setOffset(0);
                }}
              >
                <div>
                  <span className={"ep-icon " + tone}>
                    <Icon size={19} />
                  </span>
                  <span>{item}</span>
                </div>
                <strong>{query.isPending || query.error ? "—" : (counts[item] ?? 0)}</strong>
                <small>{description}</small>
              </button>
            );
          })}
        </section>
      )}
      <section className="ep-card ep-table-card">
        <div className="ep-table-heading">
          <h2>{orders ? "Order uploads" : "Claim records"}</h2>
          <p>
            {orders
              ? "Open an order to see its submissions, receipt and snapshot operator."
              : "Open a claim to see its reported issue and related order."}
          </p>
        </div>
        <form
          className="ep-filters"
          onSubmit={(event) => {
            event.preventDefault();
            setSearch(q.trim());
            setOffset(0);
          }}
        >
          <label className="ep-search">
            <Search size={17} />
            <input
              type="search"
              maxLength={120}
              value={q}
              onChange={(event) => {
                setQ(event.target.value);
                if (!event.target.value) {
                  setSearch("");
                  setOffset(0);
                }
              }}
              placeholder={
                orders ? "Full order ID or 4-digit code" : "Claim ID, order ID, or issue"
              }
              aria-label={orders ? "Search order uploads" : "Search claims"}
            />
          </label>
          <Button type="submit" variant="outline">
            Search
          </Button>
          <select
            aria-label="Branch"
            value={branch}
            onChange={(event) => {
              setBranch(event.target.value);
              setOffset(0);
            }}
          >
            <option value="">{branches.length === 1 ? branches[0]!.name : "All branches"}</option>
            {branches.length > 1 &&
              branches.map((item) => (
                <option value={item.id} key={item.id}>
                  {item.name}
                </option>
              ))}
          </select>
          <select
            aria-label="Delivery app"
            value={app}
            onChange={(event) => {
              setApp(event.target.value);
              setOffset(0);
            }}
          >
            <option value="">All apps</option>
            {apps.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
          {orders && (
            <select
              aria-label="Upload status"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as UploadStatus | "");
                setOffset(0);
              }}
            >
              <option value="">All statuses</option>
              {uploadStatuses.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          )}
        </form>
        {query.error ? (
          <div className="ep-empty">
            <Problem error={query.error} />
            <Button variant="outline" onClick={() => void query.refetch()}>
              Retry
            </Button>
          </div>
        ) : query.isPending ? (
          <div className="ep-empty" role="status">
            Loading {view}…
          </div>
        ) : !rows.length ? (
          <div className="ep-empty">
            <span className="ep-icon">
              <Search />
            </span>
            <strong>
              {filters ? "No matching " + view : orders ? "No order uploads yet" : "No claims yet"}
            </strong>
            {filters && (
              <Button variant="outline" size="sm" onClick={reset}>
                Clear filters
              </Button>
            )}
          </div>
        ) : (
          <div className="ep-table-scroll">
            {orders && search.length === 4 && rows.length > 1 && (
              <p className="ep-search-note">
                This short code matches more than one order. Check the full order ID, app, and
                branch.
              </p>
            )}
            {orders ? (
              <table>
                <thead>
                  <tr>
                    <th scope="col">Order ID</th>
                    <th scope="col">App</th>
                    <th scope="col">Operator branch</th>
                    <th scope="col">Latest upload</th>
                    <th scope="col">Upload status</th>
                    <th scope="col">Evidence</th>
                  </tr>
                </thead>
                <tbody>
                  {orderQuery.data?.rows.slice(0, pageSize).map((item) => (
                    <tr key={item.id}>
                      <td>
                        <button className="ep-text-button ep-id" onClick={() => setUpload(item.id)}>
                          {item.orderId ?? "Order ID unreadable"}
                        </button>
                        {item.orderId && <small>Code {item.orderId.slice(-4)}</small>}
                      </td>
                      <td>{item.app}</td>
                      <td>{item.branch}</td>
                      <td>{restaurantTime(item.receivedAt)}</td>
                      <td>
                        <UploadPill status={item.status} />
                      </td>
                      <td>
                        {item.submissions} {item.submissions === 1 ? "upload" : "uploads"}
                        {item.photoExpired && <small>Latest photo expired</small>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th scope="col">Claim</th>
                    <th scope="col">App</th>
                    <th scope="col">Branch</th>
                    <th scope="col">Date</th>
                    <th scope="col">Claim status</th>
                    <th scope="col">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {claimQuery.data?.slice(0, pageSize).map((item) => (
                    <tr key={item.id}>
                      <td>
                        <button className="ep-text-button" onClick={() => setClaim(item)}>
                          {item.claimId}
                        </button>
                        <small>{item.reason}</small>
                      </td>
                      <td>{item.app}</td>
                      <td>{item.branch}</td>
                      <td>
                        {restaurantTime(item.reportedAt ?? item.orderCreatedAt)}
                        {(item.reportedAt || item.orderCreatedAt) && (
                          <small>{item.reportedAt ? "Reported" : "Order placed"}</small>
                        )}
                      </td>
                      <td>
                        <span className="ep-pill ep-neutral">{item.status}</span>
                      </td>
                      <td>
                        {money(item.chargeSar ?? item.platformAmountSar)}
                        {item.chargeSar !== null && <small>Restaurant charge</small>}
                        {item.chargeSar === null && item.platformAmountSar != null && (
                          <small>Platform amount</small>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
        {(offset > 0 || rows.length > pageSize) && (
          <div className="ep-table-foot ep-pagination">
            <Button
              size="sm"
              variant="outline"
              disabled={!offset || query.isFetching}
              onClick={() => setOffset(Math.max(offset - pageSize, 0))}
            >
              <ChevronLeft /> Previous
            </Button>
            <span>Page {offset / pageSize + 1}</span>
            <Button
              size="sm"
              variant="outline"
              disabled={rows.length <= pageSize || query.isFetching}
              onClick={() => setOffset(offset + pageSize)}
            >
              Next <ChevronRight />
            </Button>
          </div>
        )}
      </section>
      {claim && (
        <ClaimDetail
          claim={claim}
          onClose={() => setClaim(null)}
          onEvidence={(id) => {
            setClaim(null);
            setUpload(id);
          }}
        />
      )}
      {upload && <OrderDetail key={upload} id={upload} onClose={() => setUpload(null)} />}
    </>
  );
}

function money(amount: number | null) {
  return amount == null
    ? "—"
    : new Intl.NumberFormat("en-SA", { style: "currency", currency: "SAR" }).format(amount);
}

function ClaimDetail({
  claim,
  onEvidence,
  onClose,
}: {
  claim: Claim;
  onEvidence: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="ep ep-dialog">
        <DialogHeader>
          <DialogTitle>Claim {claim.claimId}</DialogTitle>
          <DialogDescription>
            {claim.app} · {claim.branch}
          </DialogDescription>
        </DialogHeader>
        <span className="ep-pill ep-neutral">{claim.status}</span>
        <dl className="ep-info">
          <div>
            <dt>Reported issue</dt>
            <dd>{claim.reason}</dd>
          </div>
          <div>
            <dt>{claim.reportedAt ? "Reported at" : "Order placed at"}</dt>
            <dd>{restaurantTime(claim.reportedAt ?? claim.orderCreatedAt)}</dd>
          </div>
          <div>
            <dt>Restaurant charge</dt>
            <dd>{money(claim.chargeSar)}</dd>
          </div>
          {claim.platformAmountSar != null && (
            <div>
              <dt>Platform amount</dt>
              <dd>{money(claim.platformAmountSar)}</dd>
            </div>
          )}
          <div>
            <dt>Order ID</dt>
            <dd>{claim.orderId ?? "Unavailable"}</dd>
          </div>
        </dl>
        {claim.notes && <p className="ep-muted">{claim.notes}</p>}
        {claim.uploadId ? (
          <Button onClick={() => onEvidence(claim.uploadId!)}>
            View order evidence <ChevronRight />
          </Button>
        ) : (
          <p className="ep-muted">No linked order evidence is available.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

function OrderDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const query = useQuery({
    queryKey: ["restaurant", "upload", id],
    queryFn: async () =>
      (await restaurantRpc("restaurant_order_details", {
        p_upload: id,
      })) as unknown as OrderDetails | null,
  });
  const [selected, setSelected] = useState("");
  const [kind, setKind] = useState<"photo" | "receipt">("photo");
  const order = query.data;
  const upload = order?.uploads.find((item) => item.id === selected) ?? order?.uploads[0];

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="ep ep-dialog ep-order-dialog">
        <DialogHeader>
          <DialogTitle>
            {order ? "Order " + (order.orderId ?? "with unreadable ID") : "Order evidence"}
          </DialogTitle>
          <DialogDescription>
            {order ? order.app + " · " + order.branch : "Packing photos and receipt checks."}
          </DialogDescription>
        </DialogHeader>
        {query.error ? (
          <Problem error={query.error} />
        ) : query.isPending ? (
          <p role="status">Loading evidence…</p>
        ) : !order || !upload ? (
          <p className="ep-muted">Order evidence is unavailable.</p>
        ) : (
          <>
            <div className="ep-detail-grid">
              <section>
                <div className="ep-asset-tabs" aria-label="Evidence type">
                  <Button
                    variant={kind === "photo" ? "secondary" : "ghost"}
                    size="sm"
                    aria-pressed={kind === "photo"}
                    onClick={() => setKind("photo")}
                  >
                    <Camera />
                    Packing photo
                  </Button>
                  <Button
                    variant={kind === "receipt" ? "secondary" : "ghost"}
                    size="sm"
                    aria-pressed={kind === "receipt"}
                    onClick={() => setKind("receipt")}
                  >
                    <FileText />
                    Receipt crop
                  </Button>
                </div>
                <EvidenceImage key={upload.id + kind} upload={upload} kind={kind} />
              </section>
              <section className="ep-detail-copy">
                <h3>Submission details</h3>
                <UploadPill status={upload.status} />
                <dl className="ep-info">
                  <div>
                    <dt>Received</dt>
                    <dd>{restaurantTime(upload.receivedAt)}</dd>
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
                    <dd>{upload.invoiceBranch || "Not read"}</dd>
                  </div>
                  <div>
                    <dt>Photo quality</dt>
                    <dd>{upload.photoQuality || "Not recorded"}</dd>
                  </div>
                </dl>
                <h3>Items on receipt</h3>
                <p className="whitespace-pre-wrap">{upload.items || "No item list recorded."}</p>
                <h3>Gemini notes</h3>
                <p className="whitespace-pre-wrap">{upload.notes || "No notes recorded."}</p>
              </section>
            </div>
            <section className="ep-submissions">
              <h3>Upload history</h3>
              {order.uploads.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  aria-pressed={item.id === upload.id}
                  onClick={() => {
                    setSelected(item.id);
                    setKind("photo");
                  }}
                >
                  <span>
                    <Clock3 size={15} />
                    {restaurantTime(item.receivedAt)}{" "}
                    <span className="ep-upload-operator">
                      {item.operator || "Operator not recorded"}
                    </span>
                  </span>
                  <UploadPill status={item.status} />
                </button>
              ))}
            </section>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function EvidenceImage({ upload, kind }: { upload: Upload; kind: "photo" | "receipt" }) {
  const canLoad = !upload.photoExpired && (kind === "photo" ? upload.hasPhoto : upload.hasReceipt);
  const [state, setState] = useState<{ url: string } | { error: unknown } | null>(null);

  useEffect(() => {
    if (!canLoad) return;
    let active = true;
    let url = "";
    void evidenceFunction<Blob>({ action: "asset", upload: upload.id, kind })
      .then((blob) => {
        if (active) {
          url = URL.createObjectURL(blob);
          setState({ url });
        }
      })
      .catch((error: unknown) => {
        if (active) setState({ error });
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [canLoad, upload.id, kind]);

  return (
    <div className="ep-evidence-frame">
      {upload.photoExpired ? (
        <div>
          <ImageOff />
          <strong>Photo deleted (retention)</strong>
        </div>
      ) : !canLoad ? (
        <div>
          <ImageOff />
          <strong>
            {kind === "receipt" ? "Receipt crop unavailable" : "Packing photo unavailable"}
          </strong>
        </div>
      ) : !state ? (
        <div role="status">Loading image…</div>
      ) : "error" in state ? (
        <div>
          <ImageOff />
          <Problem error={state.error} />
        </div>
      ) : (
        <figure>
          <img src={state.url} alt={kind === "photo" ? "Packing evidence" : "Receipt crop"} />
        </figure>
      )}
    </div>
  );
}
