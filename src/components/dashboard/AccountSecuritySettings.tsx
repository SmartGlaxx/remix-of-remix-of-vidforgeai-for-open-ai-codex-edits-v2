import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { Check, KeyRound, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { hasAuthProvider } from "@/lib/authMethods";
import { toast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function AccountSecuritySettings() {
  const { user } = useAuth();
  const [account, setAccount] = useState<User | null>(user);
  const [loadingAccount, setLoadingAccount] = useState(Boolean(user));
  const [passwordAdded, setPasswordAdded] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setAccount(user);
    setPasswordAdded(false);
    if (!user) {
      setLoadingAccount(false);
      return () => { active = false; };
    }
    setLoadingAccount(true);
    supabase.auth.getUser().then(({ data, error }) => {
      if (!active) return;
      if (error) {
        toast({ title: "Could not refresh sign-in methods", description: error.message, variant: "destructive" });
      } else {
        setAccount(data.user);
      }
      setLoadingAccount(false);
    });
    return () => { active = false; };
  }, [user]);

  if (!account) return null;

  const hasPassword = passwordAdded || hasAuthProvider(account, "email");
  const hasGoogle = hasAuthProvider(account, "google");

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError("");
    if (newPassword.length < 8) {
      setFormError("Use at least 8 characters for your password.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setFormError("The new passwords do not match.");
      return;
    }
    if (hasPassword && !currentPassword) {
      setFormError("Enter your current password to change it.");
      return;
    }

    setBusy(true);
    try {
      const { data, error } = await supabase.auth.updateUser({
        password: newPassword,
        ...(hasPassword ? { current_password: currentPassword } : {}),
      });
      if (error) throw error;
      setAccount(data.user);
      setPasswordAdded(true);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast({
        title: hasPassword ? "Password updated" : "Password added",
        description: `You can sign in with ${account.email} and your password${hasGoogle ? ", or continue with Google" : ""}.`,
      });
    } catch (error) {
      setFormError((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="workspace-card space-y-5" aria-labelledby="sign-in-methods-title">
      <div>
        <h3 id="sign-in-methods-title" className="font-bold">Sign-in methods</h3>
        <p className="mt-2 text-sm text-muted-foreground">
          {hasPassword
            ? `Email and password sign-in is enabled${hasGoogle ? ", and Google stays connected" : ""}.`
            : "Add a password to sign in with your email as well as Google. Both methods open this same account."}
        </p>
      </div>

      <div className="flex flex-wrap gap-2 text-xs">
        {hasGoogle && <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5"><Check size={13} className="text-primary" />Google connected</span>}
        {hasPassword && <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1.5"><Check size={13} className="text-primary" />Email and password enabled</span>}
      </div>

      <form onSubmit={onSubmit} className="max-w-xl space-y-4">
        <div className="space-y-2">
          <Label htmlFor="account-email">Account email</Label>
          <Input id="account-email" type="email" value={account.email ?? ""} readOnly aria-readonly="true" />
          <p className="text-xs text-muted-foreground">This is the email you will use with your password.</p>
        </div>

        {hasPassword && (
          <div className="space-y-2">
            <Label htmlFor="current-password">Current password</Label>
            <Input id="current-password" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required />
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="new-password">{hasPassword ? "New password" : "Create a password"}</Label>
            <Input id="new-password" type="password" autoComplete="new-password" minLength={8} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirm-password">Confirm password</Label>
            <Input id="confirm-password" type="password" autoComplete="new-password" minLength={8} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
          </div>
        </div>

        {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}

        <Button type="submit" disabled={busy || loadingAccount}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />}
          {hasPassword ? "Change password" : "Add password"}
        </Button>
        {loadingAccount && <span className="ml-3 text-xs text-muted-foreground">Refreshing sign-in methods…</span>}
      </form>
    </section>
  );
}
