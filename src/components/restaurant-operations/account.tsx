import { useState, type FormEvent } from "react";
import { ArrowRight, Camera, ClipboardList, ShieldCheck } from "lucide-react";
import { Button } from "../ui/button";
import { RESTAURANT_AUTH_RETURN, restaurantClient } from "../../lib/restaurant-operations";

export function AccountScreen({ hasInvite }: { hasInvite: boolean }) {
  const [mode, setMode] = useState(hasInvite ? "signin" : "register");
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  function change(next: string) {
    setMode(next);
    setError("");
    setNotice("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email")).trim();
    const password = String(data.get("password"));
    setWorking(true);
    setNotice("");
    setError("");
    try {
      const client = restaurantClient();
      sessionStorage.setItem(RESTAURANT_AUTH_RETURN, "1");
      if (mode === "signin") {
        const { error } = await client.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const name = String(data.get("name")).trim();
        const restaurant = hasInvite ? "" : String(data.get("restaurant")).trim();
        if (name.length < 2 || (!hasInvite && restaurant.length < 2)) {
          throw new Error("Enter your name and restaurant details.");
        }
        const { data: account, error } = await client.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: new URL("/auth/callback?flow=confirmation", window.location.origin)
              .href,
            data: {
              full_name: name,
              restaurant_entry: true,
              ...(hasInvite
                ? {}
                : { restaurant_request_id: crypto.randomUUID(), restaurant_name: restaurant }),
            },
          },
        });
        if (error) throw error;
        if (!account.session)
          setNotice("Check your work email to confirm your account, then return to Yamdy.");
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to continue. Try again.");
    } finally {
      setWorking(false);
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
            aria-current={mode === "register" ? "page" : undefined}
            onClick={() => change("register")}
          >
            {hasInvite ? "Create account" : "Register restaurant"}
          </button>
          <button
            type="button"
            aria-current={mode === "signin" ? "page" : undefined}
            onClick={() => change("signin")}
          >
            Sign in
          </button>
        </nav>
        <div className="ep-heading">
          <h2>
            {mode === "signin"
              ? "Welcome back"
              : hasInvite
                ? "Create your account"
                : "Register your restaurant"}
          </h2>
          <p>
            {hasInvite
              ? "Use the work email your invitation was sent to."
              : mode === "signin"
                ? "Sign in to your restaurant workspace."
                : "Request a Yamdy workspace for your restaurant and its branches."}
          </p>
        </div>
        <form key={mode} className="ep-form" onSubmit={(event) => void submit(event)}>
          {mode === "register" && (
            <>
              {!hasInvite && (
                <label>
                  Restaurant name
                  <input name="restaurant" minLength={2} maxLength={120} required />
                </label>
              )}
              <label>
                Your name
                <input name="name" autoComplete="name" minLength={2} maxLength={120} required />
              </label>
            </>
          )}
          <label>
            Work email
            <input name="email" autoComplete="username" type="email" required />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              minLength={mode === "register" ? 8 : undefined}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              required
            />
          </label>
          {mode === "register" && !hasInvite && (
            <p className="ep-muted">
              Yamdy Operations reviews the registration before workspace access opens.
            </p>
          )}
          {error && (
            <p className="ep-form-error" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="ep-feedback" role="status">
              {notice}
            </p>
          )}
          <Button type="submit" disabled={working}>
            {working
              ? "Working…"
              : mode === "signin"
                ? "Sign in"
                : hasInvite
                  ? "Create account"
                  : "Submit registration"}{" "}
            <ArrowRight />
          </Button>
        </form>
      </section>
    </main>
  );
}
