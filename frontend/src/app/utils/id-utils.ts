/**
 * Formats an identification number according to its document type.
 * - CEDULA_NACIONAL: X-XXXX-XXXX (up to 9 digits)
 * - RESIDENCIA_DIMEX: numeric only (up to 12 digits)
 * - PASAPORTE: uppercase alphanumeric (up to 20 chars)
 */
export function formatIdentificationNumber(value: string, tipo?: string | null): string {
  if (!value) return '';
  if (tipo === 'CEDULA_NACIONAL') {
    const raw = value.replace(/\D/g, '').slice(0, 9);
    if (raw.length > 5) {
      return `${raw[0]}-${raw.slice(1, 5)}-${raw.slice(5)}`;
    }
    if (raw.length > 1) {
      return `${raw[0]}-${raw.slice(1)}`;
    }
    return raw;
  }
  if (tipo === 'RESIDENCIA_DIMEX') {
    return value.replace(/\D/g, '').slice(0, 12);
  }
  if (tipo === 'PASAPORTE') {
    return value.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 20);
  }
  return value;
}

/**
 * Applies identification formatting directly on an HTMLInputElement event and updates the target model field.
 */
export function applyIdInputMask(event: Event, dataObj: any, field: string): void {
  const input = event.target as HTMLInputElement;
  const tipo: string | undefined = dataObj?.tipoIdentificacion;
  if (tipo === 'CEDULA_NACIONAL' || tipo === 'RESIDENCIA_DIMEX' || tipo === 'PASAPORTE') {
    const formatted = formatIdentificationNumber(input.value, tipo);
    dataObj[field] = formatted;
    input.value = formatted;
  }
}
