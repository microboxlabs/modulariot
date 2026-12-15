import { I18nRecord } from "@/features/i18n/i18n.service.types";
import { Conditions } from "./table-item.type";
import Image from "next/image";
import { Tooltip } from "flowbite-react";
import { trDynamic } from "@/features/i18n/tr.service";
import { twMerge } from "tailwind-merge";
export default function ConditionIcon({
  condition,
  size = "h-10 w-10",
  dict,
  placement = "top",
  className,
}: {
  condition: string;
  size?: string;
  dict: I18nRecord;
  placement?: "top" | "bottom" | "left" | "right";
  /** Over the condition's own colours. */
  className?: string;
}) {
  const path = `symptoms.${condition}`;
  const label = trDynamic(path, dict);
  const displayLabel =
    label === path
      ? "Sin condición"
      : label.charAt(0).toUpperCase() + label.slice(1).toLowerCase();

  return (
    <div className="relative inline-block">
      <Tooltip
        style="auto"
        placement={placement}
        content={
          <div className="z-50 px-2 py-1 text-sm text-gray-700 dark:text-gray-100 bg-white dark:bg-gray-600 rounded-md whitespace-nowrap shadow-lg border border-gray-200 dark:border-gray-500 text-center">
            {displayLabel}
          </div>
        }
      >
        <div
          className={twMerge(
            `${size} display-flex justify-center items-center ${Conditions[condition as keyof typeof Conditions]?.innerColor} ${Conditions[condition as keyof typeof Conditions]?.color} border-2 rounded-full cursor-pointer`,
            className
          )}
        >
          <Image
            src={Conditions[condition as keyof typeof Conditions]?.icon}
            alt={condition}
            width={100}
            height={100}
          />
        </div>
      </Tooltip>
    </div>
  );
}
