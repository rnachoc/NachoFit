"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  Download,
  Upload,
  AlertCircle,
  CheckCircle2,
  Database,
  ShieldAlert,
  FileSpreadsheet,
  X,
} from "lucide-react";
import { exportBackupJson, importBackupJson } from "@/lib/db/backup";
import {
  buildFoodLogsCsv,
  buildDailySummaryCsv,
  buildWeightLogsCsv,
} from "@/lib/db/csv-export";
import { db } from "@/lib/db/opencalory-db";
import { DEFAULT_RDA_MICROS } from "@/lib/nutrition/goals";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { triggerHaptic } from "@/lib/motion";
import type { UserGoals } from "@/types/nutrition";

type CsvExportKind = "food-logs" | "daily-summary" | "weight-logs";

const FALLBACK_USER_GOALS: UserGoals = {
  id: "active",
  dailyCalories: 2000,
  proteinG: 150,
  carbsG: 200,
  fatG: 65,
  fiberG: 30,
  micronutrientTargets: { ...DEFAULT_RDA_MICROS },
  mealSlots: [],
  updatedAt: 0,
};

function downloadTextFile(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface CsvExportOption {
  kind: CsvExportKind;
  label: string;
  filenamePrefix: string;
  successMessage: string;
  build: () => Promise<string>;
}

const CSV_EXPORT_OPTIONS: CsvExportOption[] = [
  {
    kind: "food-logs",
    label: "CSV de comidas",
    filenamePrefix: "nachofit-comidas",
    successMessage: "¡CSV de comidas exportado!",
    build: async () => {
      const logs = await db.foodLogs.toArray();
      return buildFoodLogsCsv(logs);
    },
  },
  {
    kind: "daily-summary",
    label: "CSV de resumen diario",
    filenamePrefix: "nachofit-resumen-diario",
    successMessage: "¡CSV de resumen diario exportado!",
    build: async () => {
      const [logs, goals] = await Promise.all([
        db.foodLogs.toArray(),
        db.userGoals.get("active"),
      ]);
      return buildDailySummaryCsv(logs, goals ?? FALLBACK_USER_GOALS);
    },
  },
  {
    kind: "weight-logs",
    label: "CSV de pesos",
    filenamePrefix: "nachofit-pesos",
    successMessage: "¡CSV de pesos exportado!",
    build: async () => {
      const weights = await db.weightLogs.toArray();
      return buildWeightLogsCsv(weights);
    },
  },
];

interface BackupPanelProps {
  className?: string;
}

export function BackupPanel({ className }: BackupPanelProps) {
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const [isExporting, setIsExporting] = useState(false);
  const [exportingCsvKind, setExportingCsvKind] = useState<CsvExportKind | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusType, setStatusType] = useState<"success" | "error" | null>(null);
  const [pendingReplaceFile, setPendingReplaceFile] = useState<File | null>(null);
  const [localRecordCounts, setLocalRecordCounts] = useState<{
    foodLogs: number;
    customRecipes: number;
    weightLogs: number;
    foodsCache: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!pendingReplaceFile) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setPendingReplaceFile(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [pendingReplaceFile]);

  const readFileAsText = (file: File): Promise<string> => {
    if (typeof file.text === "function") {
      return file.text();
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error);
      reader.readAsText(file);
    });
  };

  const handleExport = async () => {
    try {
      setIsExporting(true);
      setStatusMessage(null);
      setStatusType(null);

      const json = await exportBackupJson();
      const timestamp = new Date().toISOString().slice(0, 10);
      downloadTextFile(
        json,
        `nachofit-backup-${timestamp}.json`,
        "application/json"
      );

      setStatusType("success");
      setStatusMessage("¡Copia de seguridad exportada!");
    } catch (err) {
      setStatusType("error");
      setStatusMessage(err instanceof Error ? err.message : "No se pudo exportar la copia");
    } finally {
      setIsExporting(false);
    }
  };

  const handleCsvExport = async (option: CsvExportOption) => {
    try {
      setExportingCsvKind(option.kind);
      setStatusMessage(null);
      setStatusType(null);
      triggerHaptic(8);

      const csv = await option.build();
      const timestamp = new Date().toISOString().slice(0, 10);
      downloadTextFile(
        csv,
        `${option.filenamePrefix}-${timestamp}.csv`,
        "text/csv;charset=utf-8"
      );

      setStatusType("success");
      setStatusMessage(option.successMessage);
    } catch (err) {
      setStatusType("error");
      setStatusMessage(err instanceof Error ? err.message : "No se pudo exportar el CSV");
    } finally {
      setExportingCsvKind(null);
    }
  };

  const executeImportFile = async (file: File, mode: "merge" | "replace") => {
    try {
      setIsImporting(true);
      setStatusMessage(null);
      setStatusType(null);

      const text = await readFileAsText(file);
      const result = await importBackupJson(text, mode);

      const counts = result.importedCounts;
      const parts = [
        `${counts.foodLogs} ${counts.foodLogs === 1 ? "registro" : "registros"}`,
        `${counts.foodsCache} ${counts.foodsCache === 1 ? "alimento" : "alimentos"}`,
        `${counts.customRecipes} ${counts.customRecipes === 1 ? "receta" : "recetas"}`,
        `${counts.userGoals} ${counts.userGoals === 1 ? "objetivo" : "objetivos"}`,
      ];
      if (typeof counts.weightLogs === "number") {
        parts.push(`${counts.weightLogs} ${counts.weightLogs === 1 ? "peso" : "pesos"}`);
      }
      if (typeof counts.pinnedFoods === "number") {
        parts.push(`${counts.pinnedFoods} fijados`);
      }

      setStatusType("success");
      const syncNote = result.syncPending
        ? " (reemplazo en la nube pendiente hasta desbloquear o reconectar)"
        : "";
      setStatusMessage(`Importado: ${parts.join(", ")}${syncNote}`);
    } catch (err) {
      setStatusType("error");
      setStatusMessage(err instanceof Error ? err.message : "No se pudo importar la copia");
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (importMode === "replace") {
      try {
        const [foodLogs, customRecipes, weightLogs, foodsCache] = await Promise.all([
          db.foodLogs.count(),
          db.customRecipes.count(),
          db.weightLogs.count(),
          db.foodsCache.count(),
        ]);
        setLocalRecordCounts({ foodLogs, customRecipes, weightLogs, foodsCache });
      } catch {
        setLocalRecordCounts(null);
      }
      setPendingReplaceFile(file);
      return;
    }

    await executeImportFile(file, "merge");
  };

  const handleCancelReplace = () => {
    setPendingReplaceFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleConfirmReplace = async () => {
    const file = pendingReplaceFile;
    setPendingReplaceFile(null);
    if (!file) return;
    await executeImportFile(file, "replace");
  };

  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  return (
    <section className={`bg-card border border-border/50 rounded-2xl p-4 sm:p-5 space-y-4 ${className || ""}`}>
      {/* Header */}
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-2xl bg-[var(--macro-calories)]/15 flex items-center justify-center text-[var(--macro-calories)] shrink-0">
          <Database className="w-4 h-4" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-bold text-foreground tracking-tight">Copia de seguridad y restauración</h2>
          <p className="text-xs text-muted-foreground">Copia JSON completa, exportación CSV e importación segura</p>
        </div>
      </div>

      {/* Export JSON Section */}
      <div className="bg-surface-sub rounded-xl p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="text-xs font-semibold text-foreground">Exportar copia</div>
          <div className="text-[11px] text-muted-foreground">
            Descarga una copia v3 con comidas, alimentos, recetas, pesos, fijados, objetivos, entrenos y plan de comidas
          </div>
        </div>
        <button
          type="button"
          onClick={handleExport}
          disabled={isExporting || exportingCsvKind !== null}
          className="touch-target tactile-press w-full sm:w-auto justify-center bg-foreground text-background hover:opacity-90 font-semibold px-3.5 py-2 rounded-full text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 shadow-xs"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isExporting ? "Exportando…" : "Exportar copia"}</span>
        </button>
      </div>

      {/* Export CSV Section */}
      <div className="bg-surface-sub rounded-xl p-3 space-y-2.5">
        <div className="space-y-0.5">
          <div className="text-xs font-semibold text-foreground">Exportar CSV</div>
          <div className="text-[11px] text-muted-foreground">
            Hojas de cálculo con comidas, resumen diario y pesos
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {CSV_EXPORT_OPTIONS.map((option) => {
            const isBusy = exportingCsvKind === option.kind;
            return (
              <button
                key={option.kind}
                type="button"
                onClick={() => void handleCsvExport(option)}
                disabled={isExporting || exportingCsvKind !== null}
                className="touch-target tactile-press w-full bg-card hover:bg-surface-elevated border border-border/50 text-foreground font-semibold px-3 py-2 rounded-full text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
                <span className="truncate">{isBusy ? "Exportando…" : option.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Import Section */}
      <div className="bg-surface-sub rounded-xl p-3 space-y-3">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-foreground">Importar copia</div>
            <div className="text-[11px] text-muted-foreground">
              Restaura los datos desde una copia válida <code className="font-mono text-[10px]">nachofit-backup.json</code>
            </div>
          </div>

          {/* Mode Selector */}
          <SegmentedControl<"merge" | "replace">
            role="group"
            ariaLabel="Modo de importación"
            value={importMode}
            onChange={(next) => {
              triggerHaptic(6);
              setImportMode(next);
            }}
            className="bg-card p-0.5 text-xs shrink-0"
            buttonClassName="px-3 py-1.5 text-[11px] cursor-pointer"
            options={[
              { value: "merge", label: "Combinar" },
              {
                value: "replace",
                label: "Reemplazar",
                activeThumbClassName: "bg-[var(--neutral-over)]",
              },
            ]}
          />
        </div>

        {importMode === "replace" && (
          <div className="flex items-start gap-2 p-2.5 rounded-xl bg-card text-[var(--neutral-over)] text-[11px]">
            <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <strong className="text-foreground">Reemplazar:</strong> borra los datos locales (y, con copias v3, también entrenos y plan) antes de restaurar.
            </div>
          </div>
        )}

        {importMode === "merge" && (
          <div className="text-[11px] text-muted-foreground">
            <strong className="text-foreground">Combinar:</strong> añade o actualiza por ID y, en caso de conflicto, gana la versión más reciente.
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          data-testid="backup-file-input"
          onChange={handleFileSelect}
          className="hidden"
        />

        <button
          type="button"
          onClick={triggerFileInput}
          disabled={isImporting}
          className="macro-spring active:scale-95 w-full bg-card hover:bg-surface-elevated text-foreground font-semibold px-3.5 py-2 rounded-full text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Upload className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
          <span>{isImporting ? "Importando…" : `Elegir archivo JSON para ${importMode === "replace" ? "reemplazar" : "combinar"}`}</span>
        </button>
      </div>

      {/* Status Messages */}
      {statusMessage && (
        <div
          className={`p-2.5 rounded-xl flex items-center gap-2 text-xs ${
            statusType === "success"
              ? "bg-[var(--macro-carbs)]/15 text-[var(--macro-carbs)] animate-check-pop"
              : "bg-surface-sub text-[var(--neutral-over)]"
          }`}
        >
          {statusType === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          <span className="leading-snug">{statusMessage}</span>
        </div>
      )}
      {/* Replace Confirmation Modal */}
      {pendingReplaceFile && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar reemplazo"
          data-testid="replace-confirm-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/72 animate-backdrop-in"
          onClick={handleCancelReplace}
        >
          <div
            className="w-full max-w-md surface-elevated-sheet rounded-3xl p-5 space-y-4 animate-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-[var(--neutral-over)]/15 flex items-center justify-center text-[var(--neutral-over)] shrink-0">
                  <ShieldAlert className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-foreground">
                    ¿Reemplazar todos los datos locales?
                  </h3>
                  <p className="text-[11px] text-muted-foreground truncate max-w-[240px]">
                    {pendingReplaceFile.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCancelReplace}
                aria-label="Cancelar reemplazo"
                className="touch-target tactile-press p-1.5 rounded-full text-muted-foreground hover:text-foreground hover:bg-surface-sub"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              Se borrarán para siempre tus registros actuales antes de restaurar la copia elegida.
            </p>

            {localRecordCounts && (
              <div className="grid grid-cols-2 gap-2 p-3 rounded-2xl bg-surface-sub border border-border/50 text-xs tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Comidas</span>
                  <strong className="text-foreground">{localRecordCounts.foodLogs.toLocaleString()}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Pesos</span>
                  <strong className="text-foreground">{localRecordCounts.weightLogs.toLocaleString()}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Recetas</span>
                  <strong className="text-foreground">{localRecordCounts.customRecipes.toLocaleString()}</strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Alimentos guardados</span>
                  <strong className="text-foreground">{localRecordCounts.foodsCache.toLocaleString()}</strong>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleCancelReplace}
                className="touch-target tactile-press px-4 py-2 rounded-full bg-surface-sub border border-border text-xs font-semibold text-foreground hover:bg-surface-elevated"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmReplace()}
                className="touch-target tactile-press px-4 py-2 rounded-full bg-foreground text-background text-xs font-semibold hover:opacity-90"
              >
                Reemplazar todo
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
