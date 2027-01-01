import { Lightbulb, Sprout, TrendingUp, Building2, CircleHelp, Layers, Triangle, Cloud } from "lucide-react";
import { CLOUDS, STAGES } from "@/lib/firstRun";

const icons = { idea: Lightbulb, early: Sprout, growth: TrendingUp, mature: Building2,
  undecided: CircleHelp, aws: Layers, azure: Triangle, gcp: Cloud };

export function Choices({ cloud, value, choose }: {
  cloud?: boolean;
  value: string;
  choose: (value: string) => void;
}) {
  const title = cloud ? "Preferred cloud" : "Product stage";
  return (
    <fieldset>
      <legend className="mb-2 font-semibold">{title}</legend>
      <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        {(cloud ? CLOUDS : STAGES).map(option => {
          const Icon = icons[option.value];
          return (
            <label key={option.value} className="flex cursor-pointer items-center gap-2 rounded-2xl bg-pressed p-3 text-sm font-semibold has-checked:bg-[#0c4a40] has-checked:text-white has-focus-visible:outline-2 xl:flex-col">
              <input className="sr-only" type="radio" name={title} value={option.value}
                checked={value === option.value} onChange={() => choose(option.value)} />
              <Icon aria-hidden className="shrink-0" />
              {option.value === "undecided" ? "Not sure" : option.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
