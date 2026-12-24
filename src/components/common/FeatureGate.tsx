import { useContext, type ReactNode } from "react";
import { AuthContext } from "@/contexts/authState";
import { canAccessFeature, minimumTier, accountTier, type FeatureKey, type PlanTier } from "@/lib/tierEntitlements";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

const features: Record<FeatureKey, string> = {
  remove_watermark: "Watermark removal", custom_logo_watermark: "Custom logo watermarks",
  social_viral_analyzer: "Viral Title Check", social_competitor_intel: "Video benchmarking",
  export_4k: "4K export", unlimited_projects: "Unlimited projects",
};

export function usePlanTier(): PlanTier {
  const auth = useContext(AuthContext);
  return auth?.planTier ?? accountTier(auth?.user);
}

export function UpgradeModal({ plan, feature }: { plan: PlanTier; feature: FeatureKey }) {
  const name = plan[0].toUpperCase() + plan.slice(1);
  return <Dialog>
    <DialogTrigger asChild><Button type="button" variant="ghost" size="sm" className="text-muted-foreground">{features[feature]} · {name}</Button></DialogTrigger>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{features[feature]}</DialogTitle>
        <DialogDescription>Available on {name} and higher plans.</DialogDescription>
      </DialogHeader>
    </DialogContent>
  </Dialog>;
}

export default function FeatureGate({ feature, fallback, children }: { feature: FeatureKey; fallback?: ReactNode; children: ReactNode }) {
  const tier = usePlanTier();
  return canAccessFeature(tier, feature) ? <>{children}</> : <>{fallback ?? <UpgradeModal plan={minimumTier[feature]} feature={feature} />}</>;
}
