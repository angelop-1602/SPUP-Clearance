import { cn } from "@/lib/utils";

interface StatusBadgeProps {
  status: "Submitted" | "Cleared";
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const getStatusStyles = () => {
    switch (status) {
      case "Submitted":
        return "bg-pending-surface text-pending-ink border-pending-border";
      case "Cleared":
        return "bg-cleared-surface text-cleared-ink border-cleared-border";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap px-2.5 py-1 rounded-md text-xs font-semibold border",
        getStatusStyles(),
        className
      )}
    >
      {status}
    </span>
  );
}
