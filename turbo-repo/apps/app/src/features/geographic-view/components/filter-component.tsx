import React, { useEffect, useState } from "react";
import MapButton from "./map-button";
import Image from "next/image";
import { IconType } from "react-icons";
import { FaRegTrashAlt } from "react-icons/fa";
import CustomTooltip from "@/features/common/components/custom-tooltip/custom-tooltip";

// Export the Option type so it can be imported in other files
export type Option = {
  text: string;
  filter_value: string;
  icon: string | React.ReactElement;
  code: string;
  activated: boolean;
};

function optionsAnimationClass(expanded: boolean, animar: boolean): string {
  if (expanded) return "animate-show pointer-events-auto";
  if (animar) return "animate-hide-width pointer-events-none";
  return "pointer-events-none max-w-0 overflow-hidden opacity-0";
}

export default function FilterComponent({
  icon,
  options,
  label,
  icon_size = "w-5 h-5",
  onChange,
}: {
  icon: string | IconType;
  options: Option[];
  label: string;
  icon_size?: string;
  onChange?: (updatedOptions: Option[]) => void;
}) {
  const [expanded, set_expanded] = useState(false);
  // la animación de cierre solo corresponde a cerrar un filtro abierto: al
  // montar, el filtro nace ya cerrado, sin abrirse y cerrarse
  const [animar, setAnimar] = useState(false);
  useEffect(() => {
    if (expanded) setAnimar(true);
  }, [expanded]);

  const activatedCount = options.filter((option) => option.activated).length;

  const handleOptionToggle = (index: number) => {
    const new_options = options.map((opt, i) =>
      i === index ? { ...opt, activated: !opt.activated } : opt
    );
    if (onChange) {
      onChange(new_options);
    }
  };

  const handleClearOptions = () => {
    const new_options = options.map((opt) => ({ ...opt, activated: false }));
    set_expanded(false);
    if (onChange) {
      onChange(new_options);
    }
  };

  return (
    <div className="relative h-full flex flex-row gap-2 z-0">
      <div
        className={`relative h-10 ${
          expanded ? "max-w-10" : "max-w-[1000px]"
        } transition-all duration-300`}
      >
        <MapButton
          main_color="bg-white dark:bg-gray-800"
          button_color="bg-white dark:bg-gray-800"
          icon={icon as IconType}
          text={label}
          icon_size={icon_size}
          onClick={() => set_expanded(!expanded)}
          hover_disabled={expanded}
        />
        <div className="absolute h-10 w-10 top-0 left-0">
          <div
            className={`flex flex-row items-center justify-center gap-2 absolute transition-all duration-300 right-[-6px] top-[-6px] border-2 border-white z-20 bg-amber-300 rounded-full w-5 h-5 ${
              activatedCount > 0 ? "opacity-100" : "opacity-0"
            }`}
          >
            <p className="text-gray-900 text-xs w-5 h-5 text-center mt-1">
              {activatedCount}
            </p>
          </div>
        </div>
      </div>
      <div
        className={`h-10 transition-all duration-300 ease-in-out !flex justify-center items-center flex-row gap-2 w-fit ${optionsAnimationClass(
          expanded,
          animar
        )}  `}
      >
        {options.map((option, index) => (
          <div
            onClick={() => handleOptionToggle(index)}
            key={index}
            className={`w-8 h-8 bg-blue-500 ${option.activated ? "outline outline-2 outline-white" : ""}  rounded-full ${
              typeof option.icon === "string" ? "" : ""
            } flex items-center justify-center transition-all duration-100 hover:cursor-pointer hover:border-gray-300`}
          >
            {typeof option.icon === "string" ? (
              <CustomTooltip
                placement="bottom"
                content={
                  <div className="z-50 px-2 py-1 text-sm text-gray-700 dark:text-gray-100 bg-white dark:bg-gray-600 rounded-md whitespace-nowrap">
                    {option.text}
                  </div>
                }
              >
                <div className="flex justify-center items-center w-full h-full rounded-full hover:brightness-75 bg-blue-500">
                  <Image
                    src={option.icon}
                    alt="icono"
                    width={24}
                    height={24}
                    className="w-6 h-6"
                  />
                </div>
              </CustomTooltip>
            ) : (
              option.icon
            )}
          </div>
        ))}
        <div
          onClick={handleClearOptions}
          className="w-7 h-7 bg-red-500 rounded-full p-1 flex items-center justify-center hover:cursor-pointer hover:border-2 hover:border-gray-300 text-white"
        >
          <FaRegTrashAlt />
        </div>
      </div>
    </div>
  );
}
