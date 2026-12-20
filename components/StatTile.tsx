import { num } from "@/lib/format";
import { Money } from "@/components/BlurToggle";

export default function StatTile({
  label,
  value,
  isCurrency = true,
}: {
  label: string;
  value: number | null;
  isCurrency?: boolean;
}) {
  return (
    <div className="card p-5">
      <div className="text-sm text-gray-500 mb-1">{label}</div>
      <div className="text-xl sm:text-2xl font-semibold tabular-nums break-words">
        {value == null ? <span className="text-muted font-normal">—<span className="sr-only">non disponible</span></span> : isCurrency ? <Money value={value} /> : `${num(value, 1)} %`}
      </div>
    </div>
  );
}
