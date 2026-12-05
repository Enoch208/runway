import type { LucideIcon, LucideProps } from "lucide-react";
export {
  ChartNoAxesCombined as Analytics01Icon,
  CheckCircle as CheckmarkCircle02Icon,
  Database as Database01Icon,
  GitFork as GitForkIcon,
  ShieldCheck as SecurityCheckIcon,
  CircleStop as StopCircleIcon,
  Check as Tick02Icon,
  Wallet as WalletIcon,
  CalendarClock as CalendarIcon,
  ShieldCheck as PolicyIcon,
  Activity as ActivityIcon,
  Layers3 as LayersIcon,
  ScanSearch as SearchIcon,
} from "lucide-react";
export function Icon({
  icon: Component,
  ...props
}: LucideProps & { icon: LucideIcon }) {
  return <Component {...props} aria-hidden />;
}
