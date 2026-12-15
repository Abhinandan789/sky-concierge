"use client";

import { useRouter } from "next/navigation";
import { SKY_QUALITY_PRESETS } from "@/config/sky-quality";

/**
 * "How dark is your sky?" — four self-identified classes instead of a real
 * light-pollution map. The choice lands in the URL (`?bortle=6`), so the
 * server recomputes the verdict with it and a shared link keeps it.
 */
export function SkyQualityPicker({ value }: { value: number }) {
  const router = useRouter();

  const current = SKY_QUALITY_PRESETS.reduce((closest, preset) =>
    Math.abs(preset.bortle - value) < Math.abs(closest.bortle - value)
      ? preset
      : closest,
  );

  const onChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const url = new URL(window.location.href);
    url.searchParams.set("bortle", event.target.value);
    url.hash = "details";
    router.push(`${url.pathname}${url.search}${url.hash}`);
  };

  return (
    <label className="block">
      <span className="sr-only">Sky brightness at your spot</span>
      <select
        value={current.bortle}
        onChange={onChange}
        className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-slate-200 focus:border-cyan-400/60 focus:outline-none"
      >
        {SKY_QUALITY_PRESETS.map((preset) => (
          <option key={preset.bortle} value={preset.bortle} className="bg-[#0a0a1c]">
            {preset.label} — Bortle {preset.bortle}
          </option>
        ))}
      </select>
    </label>
  );
}
