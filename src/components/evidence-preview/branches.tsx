import { useState, type FormEvent } from "react";
import { ArrowRight, Building2, Plus } from "lucide-react";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import type { RestaurantBranch } from "./fixtures";

export function BranchesScreen({
  branches,
  onAdd,
  onOpenOrders,
}: {
  branches: RestaurantBranch[];
  onAdd: (branch: RestaurantBranch) => void;
  onOpenOrders: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState("");

  function openForm() {
    setError("");
    setAdding(true);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get("name")).trim();
    const city = String(data.get("city")).trim();
    if (!name || !city) {
      setError("Enter a branch name and city.");
      return;
    }
    if (branches.some((branch) => branch.name.toLowerCase() === name.toLowerCase())) {
      setError("A branch with this name already exists in this workspace.");
      return;
    }
    onAdd({ name, city });
    setCreated(name);
    setAdding(false);
  }

  return (
    <>
      <header className="ep-page-heading ep-heading">
        <div>
          <h1>Branches</h1>
          <p>
            Set up locations for order and claim lookup and assign managers to a branch in Team.
          </p>
        </div>
        {branches.length > 0 && (
          <Button onClick={openForm}>
            <Plus /> Add branch
          </Button>
        )}
      </header>
      <section className="ep-card ep-table-card">
        <div className="ep-table-heading">
          <h2>Restaurant locations</h2>
          <p>Use the branch name your team recognizes from the Telegram upload workflow.</p>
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
                {branches.map(({ name, city }) => (
                  <tr key={name}>
                    <td>
                      <strong>{name}</strong>
                    </td>
                    <td>{city}</td>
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
            <p>Start with one location. You can add more branches as your team grows.</p>
            <Button onClick={openForm}>
              <Plus /> Add branch
            </Button>
          </div>
        )}
      </section>
      {created && (
        <p className="ep-feedback" role="status">
          {created} added to this preview.
        </p>
      )}
      {branches.length > 0 && (
        <div className="ep-branch-actions">
          <Button variant="outline" onClick={onOpenOrders}>
            Open orders <ArrowRight />
          </Button>
        </div>
      )}
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="ep ep-dialog">
          <DialogHeader>
            <DialogTitle>Add branch</DialogTitle>
            <DialogDescription>
              Enter the name and city of the restaurant location.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="ep-form">
            <label>
              Branch name
              <input name="name" placeholder="e.g. Hittin" onChange={() => setError("")} required />
            </label>
            <label>
              City
              <input name="city" placeholder="e.g. Riyadh" onChange={() => setError("")} required />
            </label>
            {error && (
              <p className="ep-form-error" role="alert">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button type="submit">Create branch</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
