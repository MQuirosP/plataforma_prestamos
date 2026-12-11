import { Injectable, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, Observable, from } from 'rxjs';
import { finalize, shareReplay } from 'rxjs/operators';

export enum Role {
  ADMIN = 'ADMIN',
  PRESTAMISTA = 'PRESTAMISTA',
  COBRADOR = 'COBRADOR'
}

export enum PaymentMethod {
  EFECTIVO = 'EFECTIVO',
  SINPE = 'SINPE',
  TRANSFERENCIA = 'TRANSFERENCIA'
}

export enum FineFrequency {
  DAILY = 'DAILY',
  WEEKLY = 'WEEKLY',
  MONTHLY = 'MONTHLY'
}

export enum LoanModalidad {
  TRADICIONAL = 'TRADICIONAL',
  ALQUILER = 'ALQUILER'
}

export enum LoanFrecuencia {
  DIARIO = 'DIARIO',
  SEMANAL = 'SEMANAL',
  QUINCENAL = 'QUINCENAL',
  MENSUAL = 'MENSUAL'
}

export enum PaymentTipo {
  CUOTA_RENTA = 'CUOTA_RENTA',
  ABONO_CAPITAL = 'ABONO_CAPITAL',
  CONDONACION_MORA = 'CONDONACION_MORA',
  PAGO_MORA = 'PAGO_MORA'
}

export enum TipoIdentificacion {
  CEDULA_NACIONAL = 'CEDULA_NACIONAL',
  PASAPORTE = 'PASAPORTE',
  RESIDENCIA_DIMEX = 'RESIDENCIA_DIMEX',
  OTRO = 'OTRO'
}

export interface Payment {
  id: string;
  loanId: string;
  montoAbonado: number;
  numeroRecibo: string;
  notas?: string;
  metodoPago?: PaymentMethod;
  referenciaPago?: string | null;
  comprobanteUrl?: string | null;
  tipoPago?: PaymentTipo;
  fechaPago: string;
}

export enum LoanStatus {
  ACTIVE = 'ACTIVE',
  PAID = 'PAID'
}

export enum SubscriptionType {
  TRIAL = 'TRIAL',
  ACTIVE = 'ACTIVE',
  EXPIRED = 'EXPIRED'
}

export interface ClientDocument {
  id: string;
  clientId: string;
  url: string;
  tipo: string;
  createdAt: string;
}

export interface Client {
  id: string;
  prestamistaId: string;
  nombre: string;
  telefono: string;
  tipoIdentificacion?: TipoIdentificacion | null;
  numeroIdentificacion?: string | null;
  createdAt: string;
  updatedAt: string;
  documents?: ClientDocument[];
}

export interface Loan {
  id: string;
  prestamistaId: string;
  clientId: string;
  client?: Client;
  clienteNombre: string; // Fallback para compatibilidad
  clienteTelefono: string; // Fallback para compatibilidad
  montoOriginal: number;
  totalAPagar: number;
  cuotaSemanal: number;
  diaCobro: number;
  estado: LoanStatus;
  fechaInicio: string;
  fineAmount?: number | null;
  fineFrequency?: FineFrequency | null;
  graceDays?: number;
  tipoIdentificacion?: TipoIdentificacion | null;
  numeroIdentificacion?: string | null;

  multasAcumuladas?: number;
  montoCondonado?: number;
  modalidad?: LoanModalidad;
  frecuenciaPago?: LoanFrecuencia;
  balancePendiente: number;
  cuotaActual: number;
  cuotasTotales: number;
  payments: Payment[];
}

export interface BusinessSettings {
  id?: string;
  userId?: string;
  monedaSimbolo: string;
  monedaCodigo: string;
  timezone: string;
  nombreNegocio: string;
  plantillaWhatsapp: string;
  plantillaWhatsappMora?: string | null;
  gananciaPorcentaje: number;
  diasMinimosPrimerCobro?: number;
  modalidadPredeterminada?: LoanModalidad;
  telefono?: string;
}

export interface Subscriber {
  userId: string;
  nombre: string;
  email: string;
  telefono: string;
  subscriptionType: SubscriptionType;
  validUntil: string;
  diasRestantes: number;
}

import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class LoanService {
  private apiUrl = environment.apiUrl;

  // Signals for state management
  loans = signal<Loan[]>([]);
  settings = signal<BusinessSettings | null>(null);
  loading = signal<boolean>(false);
  error = signal<string | null>(null);
  isExpired = signal<boolean>(false);
  
  // Auth state management
  currentUser = signal<any | null>(null);
  isLoggedIn = signal<boolean>(false);
  isNewUser = signal<boolean>(false);

  // Computed KPIs
  capitalEnCalle = computed(() => {
    return this.loans()
      .filter(l => l.estado === LoanStatus.ACTIVE)
      .reduce((sum, l) => sum + Number(l.balancePendiente), 0);
  });

  porCobrarEstaSemana = computed(() => {
    return this.loans()
      .filter(l => l.estado === LoanStatus.ACTIVE)
      .reduce((sum, l) => {
        const cuota = Number(l.cuotaSemanal || 0);
        const balance = Math.max(0, Number(l.balancePendiente || 0));
        let weeklyQuota = cuota;
        if (l.frecuenciaPago === LoanFrecuencia.DIARIO) weeklyQuota = cuota * 6;
        else if (l.frecuenciaPago === LoanFrecuencia.QUINCENAL) weeklyQuota = cuota / 2;
        else if (l.frecuenciaPago === LoanFrecuencia.MENSUAL) weeklyQuota = cuota / 4;
        return sum + Math.min(weeklyQuota, balance);
      }, 0);
  });

  rendimientoEstimado = computed(() => {
    return this.loans().reduce((sum, l) => {
      const payments = l.payments || [];
      const morasCobradas = payments
        .filter((p: any) => p.tipoPago === 'PAGO_MORA')
        .reduce((s: number, p: any) => s + Number(p.montoAbonado || 0), 0);
      if (l.modalidad === 'ALQUILER') {
        const rentasCobradas = payments
          .filter((p: any) => p.tipoPago === 'CUOTA_RENTA')
          .reduce((s: number, p: any) => s + Number(p.montoAbonado || 0), 0);
        return sum + rentasCobradas + morasCobradas;
      }
      const interesPactado = Math.max(0, Number(l.totalAPagar) - Number(l.montoOriginal));
      return sum + interesPactado + morasCobradas;
    }, 0);
  });

  private accessToken: string | null = null;
  private adminBackupToken: string | null = null;

  constructor(private http: HttpClient) {}

  getAccessToken(): string | null {
    return this.accessToken;
  }

  setAccessToken(token: string | null) {
    this.accessToken = token;
  }

  getAdminBackupToken(): string | null {
    return this.adminBackupToken;
  }

  setAdminBackupToken(token: string | null) {
    this.adminBackupToken = token;
  }

  private getHeaders() {
    if (!this.accessToken) {
      return {};
    }
    return {
      headers: {
        Authorization: `Bearer ${this.accessToken}`
      }
    };
  }

  async initSession(): Promise<void> {
    // Clean up any legacy JWTs left in localStorage from older builds
    localStorage.removeItem('auth_token');
    localStorage.removeItem('auth_refresh_token');
    localStorage.removeItem('admin_backup_token');

    const user = localStorage.getItem('auth_user');
    if (user) {
      this.currentUser.set(JSON.parse(user));
      this.isLoggedIn.set(true);
      try {
        await firstValueFrom(this.refreshTokenObservable());
        void this.loadLoans();
      } catch {
        // refreshToken() already handles logout(false) when session is invalid
      }
    }
  }

  private refreshInFlight$: Observable<string> | null = null;

  refreshTokenObservable(): Observable<string> {
    if (!this.refreshInFlight$) {
      this.refreshInFlight$ = from(this.refreshToken()).pipe(
        shareReplay(1),
        finalize(() => {
          this.refreshInFlight$ = null;
        })
      );
    }
    return this.refreshInFlight$;
  }

  async refreshToken(): Promise<string> {
    try {
      const res = await firstValueFrom(
        this.http.post<{ token: string; user: any; subscription: any }>(
          `${this.apiUrl}/auth/refresh`,
          {},
          { withCredentials: true }
        )
      );
      if (res && res.token) {
        this.accessToken = res.token;
        localStorage.setItem('auth_user', JSON.stringify(res.user));
        this.currentUser.set(res.user);
        this.isExpired.set(res.subscription?.tipo === 'EXPIRED');
        return res.token;
      }
      throw new Error('No token returned');
    } catch (err: any) {
      // Only logout if the server explicitly rejects the session (401 or 403)
      if (err.status === 401 || err.status === 403) {
        this.logout(false);
      }
      throw err;
    }
  }

  async login(username: string, password: string) {
    this.loading.set(true);
    this.error.set(null);
    try {
      const res = await firstValueFrom(
        this.http.post<{ token: string; user: any; subscription: any }>(
          `${this.apiUrl}/auth/login`,
          { username, password },
          { withCredentials: true }
        )
      );

      if (res && res.token) {
        this.accessToken = res.token;
        localStorage.setItem('auth_user', JSON.stringify(res.user));
        this.currentUser.set(res.user);
        this.isNewUser.set(false);
        this.isExpired.set(res.subscription?.tipo === 'EXPIRED');
        this.isLoggedIn.set(true);

        await this.loadLoans();
      }
    } catch (err: any) {
      console.error('Login failed', err);
      this.error.set(err.error?.error || 'Credenciales inválidas o error de conexión');
    } finally {
      this.loading.set(false);
    }
  }

  async logout(notifyBackend = true) {
    if (notifyBackend) {
      try {
        await firstValueFrom(
          this.http.post<any>(
            `${this.apiUrl}/auth/logout`,
            {},
            { withCredentials: true }
          )
        );
      } catch (err) {
        console.warn('Failed to notify backend of logout:', err);
      }
    }
    this.accessToken = null;
    this.adminBackupToken = null;
    localStorage.removeItem('auth_token');
    localStorage.removeItem('auth_refresh_token');
    localStorage.removeItem('admin_backup_token');
    localStorage.removeItem('auth_user');
    this.currentUser.set(null);
    this.isLoggedIn.set(false);
    this.isNewUser.set(false);
    this.loans.set([]);
    this.settings.set(null);
  }

  async changePassword(oldPassword: string, newPassword: string): Promise<any> {
    return firstValueFrom(
      this.http.post<any>(
        `${this.apiUrl}/auth/change-password`,
        { oldPassword, newPassword },
        this.getHeaders()
      )
    );
  }

  async loadSettings() {
    try {
      const data = await firstValueFrom(
        this.http.get<BusinessSettings>(`${this.apiUrl}/settings`, this.getHeaders())
      );
      this.settings.set(data);
    } catch (err) {
      console.warn('Failed to load settings from server, loading offline fallback.');
      this.settings.set({
        monedaSimbolo: '₡',
        monedaCodigo: 'CRC',
        timezone: 'America/Costa_Rica',
        nombreNegocio: 'CAT-LOAN Credit',
        plantillaWhatsapp: 'Hola {cliente}, te escribo para recordarte que tu balance pendiente es de {moneda}{saldo}. Tu cuota programada es de {moneda}{cuota}. Favor de enviar el abono a la brevedad. ¡Gracias!',
        gananciaPorcentaje: 50
      });
    }
  }

  async updateSettings(settingsData: BusinessSettings) {
    this.loading.set(true);
    try {
      const updated = await firstValueFrom(
        this.http.post<BusinessSettings>(`${this.apiUrl}/settings`, settingsData, this.getHeaders())
      );
      this.settings.set(updated);
      return updated;
    } catch (err) {
      this.settings.set(settingsData);
      throw err;
    } finally {
      this.loading.set(false);
    }
  }

  async loadLoans() {
    this.loading.set(true);
    this.error.set(null);
    try {
      await this.loadSettings();
      const data = await firstValueFrom(
        this.http.get<Loan[]>(`${this.apiUrl}/loans`, this.getHeaders())
      );
      this.loans.set(data);
      this.isExpired.set(false);
    } catch (err: any) {
      if (err.status === 403 && err.error?.expired) {
        this.isExpired.set(true);
        this.error.set(err.error.message);
      } else {
        this.error.set('No se pudo conectar al servidor. Iniciando modo offline.');
        if (!this.settings()) {
          await this.loadSettings();
        }
      }
    } finally {
      this.loading.set(false);
    }
  }

  async createLoan(loanData: {
    clientId?: string;
    clienteNombre?: string;
    clienteTelefono?: string;
    tipoIdentificacion?: TipoIdentificacion | null;
    numeroIdentificacion?: string | null;
    montoOriginal: number;
    cuotaSemanal: number;
    diaCobro: number;
    porcentaje?: number;
    fineAmount?: number | null;
    fineFrequency?: 'DAILY' | 'WEEKLY' | 'MONTHLY' | null;
    graceDays?: number;
    totalAPagarDirect?: number | null;
    modalidad?: LoanModalidad;
    frecuenciaPago?: LoanFrecuencia;
  }) {
    this.loading.set(true);
    try {
      const newLoan = await firstValueFrom(
        this.http.post<Loan>(`${this.apiUrl}/loans`, loanData, this.getHeaders())
      );
      this.loans.update(current => [newLoan, ...current]);
      return newLoan;
    } catch (err: any) {
      if (err.status === 403 && err.error?.expired) {
        this.isExpired.set(true);
      }
      throw err;
    } finally {
      this.loading.set(false);
    }
  }

  async updateLoan(id: string, loanData: any) {
    this.loading.set(true);
    try {
      const updated = await firstValueFrom(
        this.http.put<{ success: boolean, loan: Loan }>(`${this.apiUrl}/loans/${id}`, loanData, this.getHeaders())
      );
      this.loans.update(current => current.map(l => l.id === id ? updated.loan : l));
      return updated.loan;
    } catch (err: any) {
      throw err;
    } finally {
      this.loading.set(false);
    }
  }

  async condonarMora(loanId: string, montoCondonado: number, motivo: string) {
    this.loading.set(true);
    try {
      const res = await firstValueFrom(
        this.http.post<{ success: boolean; message: string; loan: Loan }>(
          `${this.apiUrl}/loans/${loanId}/condonar-mora`,
          { montoCondonado, motivo },
          this.getHeaders()
        )
      );

      await this.loadLoans();
      return res;
    } catch (err: any) {
      throw err;
    } finally {
      this.loading.set(false);
    }
  }

  async reversarCondonacion(loanId: string, paymentId?: string) {
    this.loading.set(true);
    try {
      const res = await firstValueFrom(
        this.http.post<{ success: boolean; message: string; loan: Loan }>(
          `${this.apiUrl}/loans/${loanId}/reversar-condonacion`,
          { paymentId },
          this.getHeaders()
        )
      );

      await this.loadLoans();
      return res;
    } catch (err: any) {
      throw err;
    } finally {
      this.loading.set(false);
    }
  }

  async deleteLoan(id: string) {

    this.loading.set(true);
    try {
      await firstValueFrom(
        this.http.delete(`${this.apiUrl}/loans/${id}`, this.getHeaders())
      );
      this.loans.update(current => current.filter(l => l.id !== id));
    } catch (err: any) {
      throw err;
    } finally {
      this.loading.set(false);
    }
  }

  async addPayment(
    loanId: string,
    montoAbonado: number,
    notas: string,
    metodoPago: PaymentMethod = PaymentMethod.EFECTIVO,
    tipoPago?: PaymentTipo,
    referenciaPago?: string,
    comprobanteUrl?: string
  ) {
    this.loading.set(true);
    try {
      const newPayment = await firstValueFrom(
        this.http.post<Payment>(`${this.apiUrl}/loans/${loanId}/payments`, {
          montoAbonado,
          notas,
          metodoPago,
          tipoPago,
          ...(referenciaPago ? { referenciaPago } : {}),
          ...(comprobanteUrl ? { comprobanteUrl } : {})
        }, this.getHeaders())
      );

      this.loans.update(currentLoans => {
        return currentLoans.map(loan => {
          if (loan.id === loanId) {
            const updatedPayments = [newPayment, ...loan.payments];
            const isAlquiler = loan.modalidad === 'ALQUILER';
            
            let balancePendiente = 0;
            let cuotaActual = 0;
            let estado = loan.estado;
            
            let multas = Number(loan.multasAcumuladas || 0);
            if (newPayment.tipoPago === PaymentTipo.PAGO_MORA) {
              multas = Math.max(0, multas - Number(newPayment.montoAbonado));
            } else if (newPayment.tipoPago === PaymentTipo.CONDONACION_MORA) {
              multas = 0;
            }

            if (isAlquiler) {
              const totalAbonadoCapital = updatedPayments.filter(p => p.tipoPago === 'ABONO_CAPITAL').reduce((sum, p) => sum + Number(p.montoAbonado), 0);
              const totalAbonadoRenta = updatedPayments.filter(p => p.tipoPago === 'CUOTA_RENTA').reduce((sum, p) => sum + Number(p.montoAbonado), 0);
              balancePendiente = Math.max(0, Number(loan.montoOriginal) + multas - totalAbonadoCapital);
              cuotaActual = Math.floor(totalAbonadoRenta / Number(loan.cuotaSemanal));
              if (totalAbonadoCapital >= Number(loan.montoOriginal)) {
                estado = LoanStatus.PAID;
              }
            } else {
              const totalAbonado = updatedPayments.filter(p => p.tipoPago !== 'CONDONACION_MORA' && p.tipoPago !== 'PAGO_MORA').reduce((sum, p) => sum + Number(p.montoAbonado), 0);
              balancePendiente = Math.max(0, Number(loan.totalAPagar) + multas - totalAbonado);
              const totalCuotasEstimadas = Math.ceil(Number(loan.totalAPagar) / Number(loan.cuotaSemanal));
              const numCuotasAbonadas = Math.floor(totalAbonado / Number(loan.cuotaSemanal));
              cuotaActual = Math.min(numCuotasAbonadas, totalCuotasEstimadas);
              if (balancePendiente <= 0) {
                estado = LoanStatus.PAID;
              }
            }
            
            // Llama a re-obtener la data real en background para asegurar sincronía perfecta
            setTimeout(() => this.loadLoans(), 100);

            return {
              ...loan,
              multasAcumuladas: multas,
              balancePendiente,
              cuotaActual,
              estado,
              payments: updatedPayments
            };
          }
          return loan;
        });
      });

      return newPayment;
    } catch (err: any) {
      throw err;
    } finally {
      this.loading.set(false);
    }
  }

  async deletePayment(loanId: string, paymentId: string) {
    this.loading.set(true);
    try {
      await firstValueFrom(
        this.http.delete<any>(`${this.apiUrl}/loans/${loanId}/payments/${paymentId}`, this.getHeaders())
      );

      this.loans.update(currentLoans => {
        return currentLoans.map(loan => {
          if (loan.id === loanId) {
            const updatedPayments = loan.payments.filter(p => p.id !== paymentId);
            const isAlquiler = loan.modalidad === 'ALQUILER';
            
            let balancePendiente = 0;
            let cuotaActual = 0;

            if (isAlquiler) {
              const totalAbonadoCapital = updatedPayments.filter(p => p.tipoPago === 'ABONO_CAPITAL').reduce((sum, p) => sum + Number(p.montoAbonado), 0);
              const totalAbonadoRenta = updatedPayments.filter(p => p.tipoPago === 'CUOTA_RENTA').reduce((sum, p) => sum + Number(p.montoAbonado), 0);
              balancePendiente = Math.max(0, Number(loan.montoOriginal) + Number(loan.multasAcumuladas || 0) - totalAbonadoCapital);
              cuotaActual = Math.floor(totalAbonadoRenta / Number(loan.cuotaSemanal));
            } else {
              const totalAbonado = updatedPayments.filter(p => p.tipoPago !== 'CONDONACION_MORA' && p.tipoPago !== 'PAGO_MORA').reduce((sum, p) => sum + Number(p.montoAbonado), 0);
              balancePendiente = Math.max(0, Number(loan.totalAPagar) + Number(loan.multasAcumuladas || 0) - totalAbonado);
              const totalCuotasEstimadas = Math.ceil(Number(loan.totalAPagar) / Number(loan.cuotaSemanal));
              const numCuotasAbonadas = Math.floor(totalAbonado / Number(loan.cuotaSemanal));
              cuotaActual = Math.min(numCuotasAbonadas, totalCuotasEstimadas);
            }

            return {
              ...loan,
              balancePendiente,
              cuotaActual,
              estado: LoanStatus.ACTIVE,
              payments: updatedPayments
            };
          }
          return loan;
        });
      });

      // Sync server-side recalculated multasAcumuladas (fineService recalculates after deletion)
      await this.loadLoans();
    } catch (err: any) {
      throw err;
    } finally {
      this.loading.set(false);
    }
  }

  async toggleSubscription() {
    try {
      const res = await firstValueFrom(
        this.http.post<{ success: boolean; newStatus: string }>(`${this.apiUrl}/dev/toggle-subscription`, {}, this.getHeaders())
      );
      if (res && res.success) {
        this.isExpired.set(res.newStatus === 'EXPIRED');
        await this.loadLoans();
      }
    } catch (err) {
      this.isExpired.update(val => !val);
      if (this.isExpired()) {
        this.error.set('Su suscripción ha expirado. Por favor, contacte al administrador.');
      } else {
        this.error.set(null);
        await this.loadLoans();
      }
    }
  }

  async getSubscribers(): Promise<Subscriber[]> {
    return firstValueFrom(
      this.http.get<Subscriber[]>(`${this.apiUrl}/admin/subscribers`, this.getHeaders())
    );
  }

  async renewSubscription(userId: string, days: number): Promise<any> {
    return firstValueFrom(
      this.http.post<any>(`${this.apiUrl}/admin/renew-subscription`, { userId, days }, this.getHeaders())
    );
  }

  async getCobradores() {
    return firstValueFrom(
      this.http.get<any[]>(`${this.apiUrl}/cobradores`, this.getHeaders())
    );
  }

  async createCobrador(data: any) {
    return firstValueFrom(
      this.http.post<any>(`${this.apiUrl}/cobradores`, data, this.getHeaders())
    );
  }

  async updateCobrador(id: string, data: { nombre: string; telefono: string; password?: string }) {
    return firstValueFrom(
      this.http.put<any>(`${this.apiUrl}/cobradores/${id}`, data, this.getHeaders())
    );
  }

  async toggleSuspendCobrador(id: string): Promise<{ success: boolean; suspendido: boolean }> {
    return firstValueFrom(
      this.http.put<{ success: boolean; suspendido: boolean }>(`${this.apiUrl}/cobradores/${id}/suspender`, {}, this.getHeaders())
    );
  }

  async getCajaCobrador(cobradorId: string): Promise<{
    cobrador: { id: string; nombre: string; email?: string };
    caja: { saldoEfectivo: number; saldoSinpe: number; saldoTransferencia: number };
    total: number;
  }> {
    return firstValueFrom(
      this.http.get<any>(`${this.apiUrl}/caja/${cobradorId}`, this.getHeaders())
    );
  }

  async procesarLiquidacion(cobradorId: string, notas?: string) {
    return firstValueFrom(
      this.http.post<any>(`${this.apiUrl}/liquidaciones/procesar`, { cobradorId, notas }, this.getHeaders())
    );
  }

  async getLiquidaciones(cobradorId?: string): Promise<any[]> {
    const query = cobradorId ? `?cobradorId=${encodeURIComponent(cobradorId)}` : '';
    return firstValueFrom(
      this.http.get<any[]>(`${this.apiUrl}/liquidaciones${query}`, this.getHeaders())
    );
  }

  async getFinancialSummary(from?: string, to?: string): Promise<any> {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const query = params.toString() ? `?${params.toString()}` : '';
    return firstValueFrom(
      this.http.get<any>(`${this.apiUrl}/reports/summary${query}`, this.getHeaders())
    );
  }

  async getTenantLogs(filters: { tipoEvento?: string; startDate?: string; endDate?: string } = {}) {
    const params = new URLSearchParams();
    if (filters.tipoEvento) params.set('tipoEvento', filters.tipoEvento);
    if (filters.startDate) params.set('startDate', filters.startDate);
    if (filters.endDate) params.set('endDate', filters.endDate);
    const query = params.toString() ? `?${params.toString()}` : '';
    return firstValueFrom(
      this.http.get<ActivityLog[]>(`${this.apiUrl}/tenant/logs${query}`, this.getHeaders())
    );
  }

  getPlanConfigs(): Promise<any[]> {
    return firstValueFrom(this.http.get<any[]>(`${this.apiUrl}/plans`, this.getHeaders()));
  }
}

export interface ActivityLog {
  id: string;
  tipoEvento: string;
  descripcion: string;
  ip?: string;
  prestamistaId?: string;
  fecha: string;
}
