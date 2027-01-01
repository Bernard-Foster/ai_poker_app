"use client";

import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type AuthError,
} from "firebase/auth";
import { LogOut, Mail, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { firebaseAuth } from "@/lib/firebase/client";

type AuthMode = "signin" | "signup";

function friendlyAuthError(error: unknown) {
  const code = (error as AuthError)?.code;
  const messages: Record<string, string> = {
    "auth/email-already-in-use": "An account already exists for this email.",
    "auth/invalid-credential": "Email or password is incorrect.",
    "auth/invalid-login-credentials": "Email or password is incorrect.",
    "auth/user-not-found": "Email or password is incorrect.",
    "auth/wrong-password": "Email or password is incorrect.",
    "auth/invalid-email": "Enter a valid email address.",
    "auth/network-request-failed": "Could not reach Firebase. Check your connection and try again.",
    "auth/operation-not-allowed": "Email/password authentication is not enabled for this Firebase project.",
    "auth/weak-password": "Use at least 6 characters for the password.",
    "auth/too-many-requests": "Too many attempts. Try again later or reset your password.",
  };
  return messages[code] ?? "Authentication failed. Try again.";
}

export function AuthDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const registeredUser = user && !user.isAnonymous ? user : null;
  const [mode, setMode] = useState<AuthMode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => emailRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  if (!open) return null;

  const closeDialog = () => {
    setMessage(null);
    setResetNotice(false);
    onClose();
  };

  const changeMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setMessage(null);
    setResetNotice(false);
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      if (mode === "signup") {
        const credential = await createUserWithEmailAndPassword(
          firebaseAuth,
          email.trim(),
          password,
        );
        if (name.trim()) {
          await updateProfile(credential.user, { displayName: name.trim() });
        }
      } else {
        await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
      }
      closeDialog();
    } catch (error) {
      setMessage(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  };

  const resetPassword = async () => {
    if (!email.trim()) {
      setMessage("Enter your email address first.");
      emailRef.current?.focus();
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await sendPasswordResetEmail(firebaseAuth, email.trim());
      setResetNotice(true);
    } catch (error) {
      setMessage(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  };

  const logOut = async () => {
    setBusy(true);
    try {
      await signOut(firebaseAuth);
      closeDialog();
    } catch (error) {
      setMessage(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.currentTarget === event.target) closeDialog();
    }}>
      <section className="auth-dialog" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <button className="icon-button auth-close" type="button" aria-label="Close account dialog" onClick={closeDialog}>
          <X size={18} />
        </button>
        <span className="eyebrow">RiverLab account</span>
        <h2 id="auth-title">{registeredUser ? "Your account" : mode === "signin" ? "Welcome back" : "Create your account"}</h2>
        {registeredUser ? (
          <div className="auth-account">
            <span className="auth-avatar">{(registeredUser.displayName || registeredUser.email || "R")[0].toUpperCase()}</span>
            <div><strong>{registeredUser.displayName || "RiverLab player"}</strong><small>{registeredUser.email}</small></div>
            <button className="secondary-button auth-signout" type="button" disabled={busy} onClick={() => void logOut()}>
              <LogOut size={15} /> Sign out
            </button>
            {message && <p className="auth-error" role="alert">{message}</p>}
          </div>
        ) : (
          <>
            <div className="auth-mode" aria-label="Authentication mode">
              <button type="button" className={mode === "signin" ? "active" : ""} onClick={() => changeMode("signin")}>Sign in</button>
              <button type="button" className={mode === "signup" ? "active" : ""} onClick={() => changeMode("signup")}>Create account</button>
            </div>
            <form onSubmit={(event) => void submit(event)}>
              {mode === "signup" && (
                <label className="auth-field" key="name"><span>Name</span><input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" placeholder="Bernard" /></label>
              )}
              <label className="auth-field" key="email"><span>Email</span><input ref={emailRef} type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required /></label>
              <label className="auth-field" key="password"><span>Password</span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === "signin" ? "current-password" : "new-password"} minLength={6} required /></label>
              {message && <p className="auth-error" role="alert">{message}</p>}
              {resetNotice && <p className="auth-notice">Password reset email sent.</p>}
              <button className="primary-button auth-submit" type="submit" disabled={busy}><Mail size={16} />{busy ? "Working" : mode === "signin" ? "Sign in" : "Create account"}</button>
              {mode === "signin" && <button className="auth-reset" type="button" disabled={busy} onClick={() => void resetPassword()}>Forgot password?</button>}
            </form>
          </>
        )}
      </section>
    </div>
  );
}
