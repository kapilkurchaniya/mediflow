"use client";

import { useState, type FormEvent } from "react";
import { Loader2, Check, AlertCircle } from "lucide-react";
import { completeProvisionalDoctor } from "@/app/actions/provisional-masters";
import { actionError } from "@/lib/action-result";
import { validateDoctorCompletionFields } from "@/lib/provisional-ui";

export interface ProvisionalDoctorCompletionItem {
  id: string;
  name: string;
  regNo: string;
  qualification?: string | null;
  specialization?: string | null;
  hospital?: string | null;
  phone?: string | null;
  address?: string | null;
}

interface CompleteDoctorFormProps {
  initialData: ProvisionalDoctorCompletionItem;
  onSuccess: (doctorId: string) => void;
  onCancel?: () => void;
}

export function CompleteDoctorForm({ initialData, onSuccess, onCancel }: CompleteDoctorFormProps) {
  const idPrefix = `doc-complete-${initialData.id}`;
  const [name, setName] = useState(initialData.name);
  const [regNo, setRegNo] = useState(initialData.regNo);
  const [qualification, setQualification] = useState(initialData.qualification ?? "");
  const [specialization, setSpecialization] = useState(initialData.specialization ?? "");
  const [hospital, setHospital] = useState(initialData.hospital ?? "");
  const [phone, setPhone] = useState(initialData.phone ?? "");
  const [address, setAddress] = useState(initialData.address ?? "");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validated = validateDoctorCompletionFields({
      name,
      regNo,
      qualification,
      specialization,
      hospital,
      phone,
      address,
    });

    if (!validated.ok) {
      setError(validated.error);
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const res = await completeProvisionalDoctor({
        doctorId: initialData.id,
        ...validated.data,
      });
      const err = actionError(res);
      if (err) {
        setError(err);
        return;
      }
      onSuccess(initialData.id);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to complete doctor details.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3 text-xs">
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div>
          <label htmlFor={`${idPrefix}-name`} className="block text-[11px] font-semibold text-ink-700 mb-1">
            Doctor Name *
          </label>
          <input
            id={`${idPrefix}-name`}
            type="text"
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="input !py-1.5 text-xs"
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-regno`} className="block text-[11px] font-semibold text-ink-700 mb-1">
            Medical Council Reg No *
          </label>
          <input
            id={`${idPrefix}-regno`}
            type="text"
            required
            value={regNo}
            onChange={(e) => setRegNo(e.target.value)}
            className="input !py-1.5 text-xs font-mono"
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-qual`} className="block text-[11px] font-semibold text-ink-700 mb-1">
            Qualification *
          </label>
          <input
            id={`${idPrefix}-qual`}
            type="text"
            required
            value={qualification}
            onChange={(e) => setQualification(e.target.value)}
            placeholder="e.g. MBBS, MD"
            className="input !py-1.5 text-xs"
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-spec`} className="block text-[11px] font-semibold text-ink-700 mb-1">
            Specialization
          </label>
          <input
            id={`${idPrefix}-spec`}
            type="text"
            value={specialization}
            onChange={(e) => setSpecialization(e.target.value)}
            placeholder="e.g. General Medicine"
            className="input !py-1.5 text-xs"
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-hospital`} className="block text-[11px] font-semibold text-ink-700 mb-1">
            Hospital / Clinic *
          </label>
          <input
            id={`${idPrefix}-hospital`}
            type="text"
            value={hospital}
            onChange={(e) => setHospital(e.target.value)}
            placeholder="Hospital or clinic name"
            className="input !py-1.5 text-xs"
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-phone`} className="block text-[11px] font-semibold text-ink-700 mb-1">
            Phone
          </label>
          <input
            id={`${idPrefix}-phone`}
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Optional contact number"
            className="input !py-1.5 text-xs font-mono"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor={`${idPrefix}-address`} className="block text-[11px] font-semibold text-ink-700 mb-1">
            Clinic / Practice Address
            <span className="font-normal text-ink-400 ml-1">(hospital or address required)</span>
          </label>
          <input
            id={`${idPrefix}-address`}
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Street, city"
            className="input !py-1.5 text-xs"
          />
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-2 border-t border-ink-100">
        {onCancel && (
          <button type="button" onClick={onCancel} className="btn btn-secondary btn-sm">
            Cancel
          </button>
        )}
        <button type="submit" disabled={isSaving} className="btn btn-primary btn-sm inline-flex items-center gap-1.5">
          {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          {isSaving ? "Saving…" : "Save & Mark Complete"}
        </button>
      </div>
    </form>
  );
}
