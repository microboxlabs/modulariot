import MapTooltip from "../geographic-view/components/map-tooltip";
import BaseTable, {
  type BaseTableColumn,
} from "../common/components/base-table/base-table";
import { Button } from "flowbite-react";
import { HistoricSignal } from "./types/historic-signal.type";
import { useEffect, useMemo, useState, memo } from "react";
import { I18nRecord } from "../i18n/i18n.service.types";
import { tr } from "../i18n/tr.service";
import FormattedDate from "../common/components/formatted-date";
import { handleDownloadCsv } from "./utils/download-csv";
import PulseDetailView from "./pulse-detail-view";
import PulseSourceIndicator from "../geographic-view/components/pulse-source-indicator";
import { countPulseSources } from "../geographic-view/utils/pulse-source";
import { tripIdOfSignal } from "./utils/signal-legs";

const SummaryTooltip = memo(function SummaryTooltip({
  data,
  dateRangeDisplayed,
  dict,
  selectedPulse,
  onClearSelection,
}: {
  data: HistoricSignal[];
  dateRangeDisplayed: {
    startDate: string;
    endDate: string;
  };
  dict: I18nRecord;
  selectedPulse: HistoricSignal | null;
  onClearSelection: () => void;
}) {
  const [selectedData, setSelectedData] = useState<HistoricSignal[]>([]);
  const [distance, setDistance] = useState<number>(0);

  // Process filtered data and distance calculation in useEffect
  useEffect(() => {
    // Convert date range to timestamps once for efficient comparison
    const startTimestamp = new Date(dateRangeDisplayed.startDate).getTime();
    const endTimestamp = new Date(dateRangeDisplayed.endDate).getTime();

    // Single pass: filter and calculate distance simultaneously
    let totalDistance = 0;
    const selected_data = data.filter((signal) => {
      const signalTimestamp = new Date(signal.timestamp);
      // Apply timezone adjustment to match the pulse-range layer behavior
      const localSignalTimestamp = new Date(signalTimestamp.getTime());
      const isInRange =
        localSignalTimestamp.getTime() >= startTimestamp &&
        localSignalTimestamp.getTime() <= endTimestamp;

      // If signal is in range, add to distance calculation (convert meters to kilometers)
      if (isInRange && signal.distance > 0) {
        totalDistance += signal.distance / 1000;
      }

      return isInRange;
    });

    setSelectedData(selected_data);
    setDistance(totalDistance);
  }, [data, dateRangeDisplayed]);

  const columns = useMemo<BaseTableColumn<HistoricSignal>[]>(
    () => [
      {
        key: "timestamp",
        label: tr("signal_historic.timestamp", dict),
        filter: "date",
        value: (signal) => new Date(signal.timestamp).toISOString(),
        render: (signal) => <FormattedDate date={new Date(signal.timestamp)} />,
      },
      {
        key: "tripid",
        label: tr("signal_historic.tripid", dict),
        filter: "options",
        value: (signal) => tripIdOfSignal(signal.tripid) ?? "—",
      },
      {
        key: "speed",
        label: tr("signal_historic.speed", dict),
        value: (signal) => signal.speed || 0,
        render: (signal) => `${signal.speed || 0} Km/h`,
      },
      {
        key: "distance",
        label: tr("signal_historic.distance_between_signals", dict),
        value: (signal) => (signal.distance || 0) / 1000,
        render: (signal) => `${((signal.distance || 0) / 1000).toFixed(1)} Km`,
      },
      {
        key: "location",
        label: tr("signal_historic.location", dict),
        sortable: false,
        value: (signal) => `${signal.latitude},${signal.longitude}`,
        render: (signal) => (
          <a
            href={`https://www.google.com/maps?q=${signal.latitude},${signal.longitude}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 hover:underline dark:text-blue-400"
          >
            {signal.latitude},{signal.longitude}
          </a>
        ),
      },
      {
        key: "assetid",
        label: tr("signal_historic.assetid", dict),
        filter: "options",
        value: (signal) => String(signal.assetid || ""),
      },
      {
        key: "description",
        label: tr("signal_historic.signal_description", dict),
        filter: "options",
        value: (signal) => String(signal.signal_description || ""),
      },
    ],
    [dict]
  );

  const hasPulseSelected = selectedPulse !== null;
  const sourceCounts = countPulseSources(selectedData);
  const rowKeys = useMemo(
    () =>
      new Map(
        selectedData.map((signal, index) => [
          signal,
          `${signal.timestamp}-${index}`,
        ])
      ),
    [selectedData]
  );

  return (
    <MapTooltip
      start_right={true}
      left={5}
      top={5}
      setHoverInfo={() => {
        // Info when opened
      }}
      onExitAction={onClearSelection}
      canExit={hasPulseSelected}
    >
      {hasPulseSelected ? (
        <PulseDetailView pulse={selectedPulse} dict={dict} />
      ) : (
        <div className="p-2 pt-0 flex flex-col whitespace-nowrap text-sm font-light text-gray-700 dark:text-gray-300 gap-2">
          <p>
            {tr("signal_historic.selected_signals", dict)}:{" "}
            <span className="text-gray-700 dark:text-gray-300 font-semibold">
              {selectedData.length}
            </span>
          </p>
          <p>
            {tr("signal_historic.distance_traveled", dict)}:{" "}
            <span className="text-gray-700 dark:text-gray-300 font-semibold">
              {distance.toFixed(1)}km
            </span>
          </p>
          <PulseSourceIndicator
            appCount={sourceCounts.app}
            gpsCount={sourceCounts.gps}
            dict={dict}
          />
          <div className="h-60 w-90 flex flex-col flex-grow">
            <BaseTable
              label={tr("signal_historic.selected_signals", dict)}
              columns={columns}
              rows={selectedData}
              rowKey={(signal) => rowKeys.get(signal) ?? signal.timestamp}
              dictionary={dict}
              dense
            />
          </div>
          <Button
            onClick={() =>
              handleDownloadCsv(selectedData, dict, dateRangeDisplayed)
            }
            disabled={selectedData.length === 0}
          >
            {tr("signal_historic.download_csv", dict)}
          </Button>
        </div>
      )}
    </MapTooltip>
  );
});

export default SummaryTooltip;
