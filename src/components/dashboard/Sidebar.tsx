import { Drama, Play, Sparkles, FolderKanban, BookOpen, GitBranch, Images, Clapperboard, Beaker, Film, Download, Boxes, Activity, Settings, LogOut, User, Music2, LayoutPanelTop, TrendingUp } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { advancedTools, stageOf, stagePath, stages } from "./workflow";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";

const stageIcons = { script: BookOpen, visuals: LayoutPanelTop, generate: Clapperboard, edit: Film, export: Download };
const toolIcons = { "story-canvas": GitBranch, "story-frames": Images, "shot-lab": Beaker, music: Music2 };
// The workflow steps lead; the deeper director tools sit below and also open from inside their step.
const items = [
  { path: "/dashboard/create", label: "Create", icon: Sparkles, section: "Studio", stage: "" },
  { path: "/dashboard/projects", label: "Projects", icon: FolderKanban, section: "Studio", stage: "" },
  ...stages.map((stage) => ({ path: stagePath(stage), label: stage.label, icon: stageIcons[stage.id], section: "Video workflow", stage: stage.id })),
  ...advancedTools.map((tool) => ({ path: `/dashboard/${tool.id}`, label: tool.label, icon: toolIcons[tool.id], section: "Advanced tools", stage: "" })),
  { path: "/dashboard/explainer", label: "Explainer Studio", icon: Drama, section: "Advanced tools", stage: "" },
  { path: "/dashboard/assets", label: "Assets", icon: Boxes, section: "Workspace", stage: "" },
  { path: "/dashboard/social-readiness", label: "Social Readiness Lab", icon: TrendingUp, section: "Workspace", stage: "" },
  { path: "/dashboard/production", label: "Production", icon: Activity, section: "Workspace", stage: "" },
  { path: "/dashboard/settings", label: "Settings", icon: Settings, section: "Workspace", stage: "" },
];
interface SidebarProps {
  activePage?: string;
  explainerSearch?: string;
  collapsed?: boolean;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}
export default function Sidebar({ collapsed = false, onMouseEnter, onMouseLeave, explainerSearch }: SidebarProps) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const pathNow = useLocation().pathname.replace(/\/$/, "");
  const openStage = stageOf(pathNow.split("/").at(-1))?.id;
  const explainerStage = new URLSearchParams(explainerSearch).get("stage") || "script";
  const href = (path: string, stage: string) => {
    if (explainerSearch === undefined || !stage) return path;
    const next = new URLSearchParams(explainerSearch); next.set("stage", stage); return `/dashboard/explainer?${next}`;
  };
  const sections = [...new Set(items.map((item) => item.section))];
  return (
    <aside onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}
      className={`director-sidebar relative hidden shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 ease-out lg:flex ${collapsed ? "is-collapsed w-[76px]" : "w-60"}`}>
      <div className={`sidebar-brand flex items-center ${collapsed ? "justify-center" : ""}`}>
        <Link to="/dashboard/create" aria-label="Genvast Director home" title={collapsed ? "Genvast Director" : undefined} className={`flex min-w-0 items-center ${collapsed ? "justify-center" : "gap-3"}`}>
          <span className="brand-mark"><Play className="h-4 w-4" /></span>
          {!collapsed && <span className="sidebar-brand-name">Genvast<small>Director</small></span>}
        </Link>
      </div>
      <nav aria-label="Director sidebar" className={`flex-1 overflow-y-auto py-5 ${collapsed ? "px-2" : "px-3"}`}>
        {sections.map((section) => <div key={section} className="sidebar-group">
          <p className="sidebar-section font-semibold uppercase text-muted-foreground">{section}</p>
          <div className="space-y-1">{items.filter((item) => item.section === section).map(({ path, label, icon: Icon, stage }) => {
            const selected = explainerSearch !== undefined && stage ? stage === explainerStage : path === pathNow || !!stage && stage === openStage;
            return <Link key={path} to={href(path, stage)} title={collapsed ? label : undefined} aria-current={selected ? path === pathNow && !explainerSearch ? "page" : "step" : undefined}
              aria-label={label} className={`sidebar-link ${collapsed ? "justify-center px-0" : "px-3"} ${selected ? "is-active" : ""}`}>
              <Icon className="h-[18px] w-[18px] shrink-0" />{!collapsed && <span className="leading-tight">{label}</span>}
            </Link>;
          })}</div>
        </div>)}
      </nav>
      <div className={`space-y-3 border-t border-sidebar-border py-4 ${collapsed ? "px-2" : "px-4"}`}>
        <div title={collapsed ? (user?.email ?? "Signed in") : undefined} className={`flex min-w-0 items-center text-muted-foreground ${collapsed ? "justify-center" : "gap-3 px-1"}`}>
          <User className="h-[18px] w-[18px] shrink-0" />{!collapsed && <span className="truncate text-xs">{user?.email ?? "Signed in"}</span>}
        </div>
        <Button variant="ghost" title="Sign out" className={`w-full text-muted-foreground hover:text-foreground ${collapsed ? "justify-center px-0" : "justify-start"}`} aria-label="Sign out"
          onClick={async () => { await signOut(); navigate("/auth", { replace: true }); }}>
          <LogOut className="h-[18px] w-[18px] shrink-0" />{!collapsed && <span className="ml-3">Sign out</span>}
        </Button>
      </div>
    </aside>
  );
}
