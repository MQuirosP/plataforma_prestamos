import { Component, Input, Output, EventEmitter, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LoanService, Loan, Payment, Role, PaymentMethod, PaymentTipo } from '../services/loan.service';
import { ClientService } from '../services/client.service';
import { ToastService } from '../services/toast.service';
import { ShareService } from '../services/share.service';

@Component({
  selector: 'app-loan-statement',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <!-- Content Column -->
    <main class="max-w-md md:max-w-xl mx-auto px-4 pb-24 pt-6 space-y-6">
      
      <!-- View Mode Toggle (Shown if lastPayment exists) -->
      <div *ngIf="lastPayment" class="flex justify-end mb-2">
        <div class="flex bg-industrial-surface p-1 rounded-xl border border-industrial-border">
          <button (click)="showAsReceipt.set(false)" 
                  [class]="!showAsReceipt() ? 'bg-caterpillar text-industrial-black font-black' : 'text-industrial-muted hover:text-caterpillar font-bold'"
                  class="px-3.5 py-1.5 rounded-lg text-xs transition">
            📄 Estado de Cuenta
          </button>
          <button (click)="showAsReceipt.set(true)" 
                  [class]="showAsReceipt() ? 'bg-caterpillar text-industrial-black font-black' : 'text-industrial-muted hover:text-caterpillar font-bold'"
                  class="px-3.5 py-1.5 rounded-lg text-xs transition">
            🧾 Recibo Último Abono
          </button>
        </div>
      </div>

      <!-- STATEMENT / RECEIPT CARD DOCUMENT AREA -->
      <div id="statement-card" class="bg-industrial-dark border border-industrial-border rounded-2xl p-6 md:p-8 shadow-2xl space-y-6 relative overflow-hidden">
        <div class="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-caterpillar via-industrial-black to-caterpillar bg-[length:30px_8px]"></div>

        <!-- RECEIPT VIEW -->
        <div *ngIf="showAsReceipt() && lastPayment" class="space-y-6">
          <div class="text-center border-b border-industrial-border/60 pb-4 flex flex-col items-center">
            <img src="/assets/images/logo-header.webp" width="160" height="32" class="h-8 w-auto object-contain mb-2" alt="Logo Cat-Loan">
            <h2 class="text-sm text-caterpillar uppercase tracking-widest font-mono font-bold">Comprobante Oficial de Abono</h2>
            <p class="text-[10px] text-industrial-muted uppercase tracking-wider font-mono">
              {{ loanService.settings()?.nombreNegocio || 'CAT-LOAN Credit' }}
            </p>
            <span class="text-xs text-industrial-muted font-mono mt-1">Nº Recibo: {{ lastPayment.numeroRecibo }}</span>
          </div>

          <div class="grid grid-cols-2 gap-4 text-xs">
            <div>
              <span class="text-industrial-muted block font-mono text-[10px]">CLIENTE</span>
              <span class="text-white font-extrabold text-sm block">{{ loan.clienteNombre }}</span>
              <a [href]="'https://wa.me/' + getCleanPhone(loan.clienteTelefono || '')" target="_blank" class="text-industrial-muted hover:text-emerald-400 font-mono text-xs transition duration-150 inline-block mt-0.5">
                {{ loan.clienteTelefono }}
              </a>
            </div>
            <div class="text-right">
              <span class="text-industrial-muted block font-mono text-[10px]">FECHA / HORA</span>
              <span class="text-white font-mono block">{{ lastPayment.fechaPago | date:'dd/MM/yyyy HH:mm' }}</span>
            </div>
          </div>

          <div class="bg-industrial-surface border border-industrial-border p-4 rounded-xl space-y-3">
            <div class="flex justify-between items-center text-xs">
              <span class="text-industrial-muted uppercase font-mono">Monto Abonado:</span>
              <span class="text-semantic-emerald font-black text-base">
                {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ lastPayment.montoAbonado | number:'1.0-0' }}
              </span>
            </div>
            <div class="flex justify-between items-center text-xs">
              <span class="text-industrial-muted uppercase font-mono">Método de Pago:</span>
              <span [class]="'text-[10px] font-bold uppercase rounded px-2 py-0.5 ' + (lastPayment.metodoPago === 'EFECTIVO' ? 'bg-amber-900/50 text-amber-400' : lastPayment.metodoPago === 'SINPE' ? 'bg-blue-900/50 text-blue-400' : 'bg-purple-900/50 text-purple-400')">
                {{ lastPayment.metodoPago }}
              </span>
            </div>
            <div *ngIf="lastPayment.referenciaPago" class="flex justify-between items-center text-xs">
              <span class="text-industrial-muted uppercase font-mono">Referencia:</span>
              <span class="text-caterpillar text-xs font-mono font-bold">{{ lastPayment.referenciaPago }}</span>
            </div>
            <div *ngIf="lastPayment.comprobanteUrl" class="flex justify-between items-center text-xs">
              <span class="text-industrial-muted uppercase font-mono">Comprobante:</span>
              <button type="button" (click)="previewComprobanteUrl.set(lastPayment.comprobanteUrl)"
                      class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 hover:border-emerald-400/60 text-[10px] font-bold uppercase tracking-wide whitespace-nowrap transition">
                <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
                Ver foto
              </button>
            </div>
            <div *ngIf="lastPayment.notas" class="flex justify-between items-center text-xs">
              <span class="text-industrial-muted uppercase font-mono">Notas:</span>
              <span class="text-white text-xs font-mono">{{ lastPayment.notas }}</span>
            </div>
            <div class="flex justify-between items-center text-xs pt-2 border-t border-industrial-border/60">
              <span class="text-industrial-muted uppercase font-mono">Balance Restante:</span>
              <span class="text-caterpillar font-black text-sm">
                {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ loan.balancePendiente | number:'1.0-0' }}
              </span>
            </div>
          </div>

          <div class="text-center pt-2 text-xs text-industrial-muted italic">
            ¡Gracias por su abono puntual!
          </div>
        </div>

        <!-- FULL ACCOUNT STATEMENT VIEW -->
        <div *ngIf="!showAsReceipt() || !lastPayment" class="space-y-5">
          <div class="flex items-center justify-between gap-3 border-b border-industrial-border/60 pb-3">
            <div class="flex items-center gap-2.5">
              <img src="/assets/images/logo-header.webp" width="160" height="32" class="h-6 w-auto object-contain" alt="Logo Cat-Loan">
              <div>
                <h2 class="text-[10px] text-caterpillar uppercase tracking-widest font-mono font-black leading-tight">Estado de Cuenta Oficial</h2>
                <p class="text-[8px] text-industrial-muted uppercase tracking-wider font-mono">
                  {{ loanService.settings()?.nombreNegocio || 'CAT-LOAN Credit' }}
                </p>
              </div>
            </div>
            <span class="text-[8px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-industrial-surface border border-industrial-border text-caterpillar font-mono shrink-0">
              {{ loan.modalidad === 'ALQUILER' ? 'ALQ' : 'TRADIC' }}
            </span>
          </div>

          <!-- CLIENT INFORMATION GRID (Strict 2-column mobile layout for receipt) -->
          <div class="grid grid-cols-2 gap-3 bg-industrial-surface/40 p-3.5 rounded-xl border border-industrial-border text-xs relative">
            <div class="col-span-2">
              <span class="text-industrial-muted font-mono text-[9px] block uppercase">Cliente</span>
              <span class="text-white font-extrabold text-sm leading-tight block">{{ loan.clienteNombre }}</span>
            </div>
            <div>
              <span class="text-industrial-muted font-mono text-[9px] block uppercase">Teléfono</span>
              <span class="text-industrial-muted font-mono text-xs block">{{ loan.clienteTelefono }}</span>
            </div>
            <div>
              <span class="text-industrial-muted font-mono text-[9px] block uppercase">Fecha de Inicio</span>
              <span class="text-white font-mono text-xs block">{{ loan.fechaInicio | date:'dd/MM/yyyy' }}</span>
            </div>
          </div>

          <!-- FINANCIAL SUMMARY CARDS -->
          <div class="grid grid-cols-2 gap-4">
            <div class="bg-industrial-surface border border-industrial-border p-4 rounded-xl">
              <span class="text-industrial-muted font-mono text-[10px] uppercase block mb-1">Monto Préstamo</span>
              <span class="text-white font-black text-xl block">
                {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ loan.totalAPagar | number:'1.0-0' }}
              </span>
            </div>
            <div class="bg-industrial-surface border border-industrial-border p-4 rounded-xl">
              <span class="text-industrial-muted font-mono text-[10px] uppercase block mb-1">Total Abonado</span>
              <span class="text-semantic-emerald font-black text-xl block">
                {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ getTotalAbonado() | number:'1.0-0' }}
              </span>
            </div>
            <div class="bg-industrial-surface border border-industrial-border p-4 rounded-xl">
              <span class="text-industrial-muted font-mono text-[10px] uppercase block mb-1">Moras Pagadas</span>
              <span class="text-rose-400 font-black text-xl block">
                {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ getMorasPagadas() | number:'1.0-0' }}
              </span>
            </div>
            <div class="bg-industrial-surface border-2 border-caterpillar/20 p-4 rounded-xl">
              <span class="text-caterpillar font-mono text-[10px] uppercase font-bold block mb-1">Restante</span>
              <span class="text-caterpillar font-black text-xl block">
                {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ loan.balancePendiente | number:'1.0-0' }}
              </span>
            </div>
          </div>

          <!-- PENDING FINES BANNER (IF ANY) -->
          <div *ngIf="loan.multasAcumuladas && loan.multasAcumuladas > 0"
               class="bg-red-950/30 border border-semantic-red/40 p-3.5 rounded-xl flex items-center justify-between text-xs">
            <span class="text-semantic-red font-bold uppercase font-mono">Mora Pendiente Acumulada</span>
            <span class="text-semantic-red font-black text-sm">
              + {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ loan.multasAcumuladas | number:'1.0-0' }}
            </span>
          </div>

          <!-- CONDONED FINE BANNER (IF ANY) -->
          <div *ngIf="loan.montoCondonado && loan.montoCondonado > 0" 
               class="bg-amber-950/40 border border-amber-500/40 p-3.5 rounded-xl flex items-center justify-between text-xs">
            <div class="flex items-center gap-2">
              <span class="text-base">🎁</span>
              <div>
                <span class="text-amber-400 font-bold block">Mora Condonada Anteriormente</span>
                <span class="text-amber-300/70 text-[10px] font-mono">Exoneración registrada en el historial</span>
              </div>
            </div>
            <div class="flex items-center gap-3">
              <span class="text-amber-400 font-black text-sm">
                -{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ loan.montoCondonado | number:'1.0-0' }}
              </span>
              <button *ngIf="loanService.currentUser()?.rol !== Role.COBRADOR"
                      (click)="confirmReversarCondonacion()"
                      class="bg-amber-500/20 border border-amber-500/40 text-amber-300 hover:bg-amber-500 hover:text-industrial-black px-2 py-1 rounded transition text-[10px] font-bold">
                Reversar
              </button>
            </div>
          </div>

          <!-- PAYMENT PROGRESS BAR -->
          <div class="bg-industrial-surface border border-industrial-border p-4 rounded-xl space-y-2">
            <div class="flex justify-between text-xs font-mono">
              <span class="text-industrial-muted uppercase">Progreso de Cuotas</span>
              <span class="text-white font-bold">Cuota {{ loan.cuotaActual }} de {{ loan.cuotasTotales }}</span>
            </div>
            <div class="w-full bg-industrial-dark h-3 rounded-full overflow-hidden border border-industrial-border">
              <div class="bg-caterpillar h-full rounded-full transition-all duration-300"
                   [style.width.%]="getProgressPercentage()"></div>
            </div>
          </div>

          <!-- MOVEMENTS TABLE -->
          <div class="space-y-3">
            <h3 class="text-xs text-caterpillar uppercase font-mono font-bold tracking-wider">Historial de Movimientos y Abonos</h3>
            
            <div class="border border-industrial-border rounded-xl overflow-hidden bg-industrial-surface/30">
              <div *ngIf="!loan.payments || loan.payments.length === 0" class="text-xs text-industrial-muted text-center py-8">
                No se han registrado abonos ni movimientos para este préstamo.
              </div>

              <div *ngIf="loan.payments && loan.payments.length > 0" class="divide-y divide-industrial-border/60">
                <div *ngFor="let pay of getVisiblePayments()" 
                     [class]="'p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs transition ' + (pay.tipoPago === PaymentTipo.CONDONACION_MORA ? 'bg-amber-950/30' : pay.tipoPago === PaymentTipo.PAGO_MORA ? 'bg-rose-950/30' : 'hover:bg-industrial-surface/80')">
                  
                  <div class="space-y-1 min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span class="font-mono text-industrial-muted text-[10px] whitespace-nowrap">{{ pay.numeroRecibo }}</span>
                      <span *ngIf="pay.tipoPago === PaymentTipo.CONDONACION_MORA" 
                            class="text-[9px] font-bold uppercase rounded px-1.5 py-0.5 bg-amber-500/20 text-amber-300 border border-amber-500/30 whitespace-nowrap">
                        🎁 Condonación de Mora
                      </span>
                      <span *ngIf="pay.metodoPago && pay.tipoPago !== PaymentTipo.CONDONACION_MORA" 
                        [class]="'text-[9px] font-bold uppercase rounded px-1.5 py-0.5 inline-block whitespace-nowrap ' + (pay.metodoPago === 'EFECTIVO' ? 'bg-amber-900/50 text-amber-400' : pay.metodoPago === 'SINPE' ? 'bg-blue-900/50 text-blue-400' : 'bg-purple-900/50 text-purple-400')">
                        {{ pay.metodoPago }}
                      </span>
                      <span *ngIf="pay.referenciaPago" class="text-[10px] text-caterpillar font-mono whitespace-nowrap">Ref: {{ pay.referenciaPago }}</span>
                      <button *ngIf="pay.comprobanteUrl" type="button" (click)="previewComprobanteUrl.set(pay.comprobanteUrl)"
                              class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 hover:border-emerald-400/60 text-[10px] font-bold uppercase tracking-wide whitespace-nowrap transition">
                        <svg class="w-3 h-3 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
                        Comprobante
                      </button>
                    </div>
                    <span class="text-[11px] text-white font-mono block">{{ pay.fechaPago | date:'dd/MM/yyyy HH:mm' }}</span>
                    <span *ngIf="pay.notas" class="text-[10px] text-industrial-muted block italic">{{ pay.notas }}</span>
                  </div>

                  <div class="flex items-center justify-between w-full md:w-auto gap-3 mt-1 md:mt-0 shrink-0">
                    <span [class]="'whitespace-nowrap shrink-0 ' + (pay.tipoPago === PaymentTipo.CONDONACION_MORA ? 'text-amber-400 font-black text-sm font-mono' : pay.tipoPago === PaymentTipo.PAGO_MORA ? 'text-rose-400 font-black text-sm font-mono' : 'text-semantic-emerald font-black text-sm font-mono')">
                      {{ pay.tipoPago === PaymentTipo.CONDONACION_MORA ? '-' : pay.tipoPago === PaymentTipo.PAGO_MORA ? '' : '+' }}{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ pay.montoAbonado | number:'1.0-0' }}
                    </span>

                    <div class="flex items-center gap-1.5">
                      <button (click)="viewReceipt(pay)"
                              class="text-caterpillar hover:text-caterpillar-dark p-1.5 rounded-lg hover:bg-industrial-dark transition"
                              title="Ver Recibo Individual">
                        <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                      </button>

                      <button *ngIf="loanService.currentUser()?.rol !== Role.COBRADOR" 
                              (click)="pay.tipoPago === PaymentTipo.CONDONACION_MORA ? confirmReversarCondonacion(pay.id) : onDeletePayment(pay.id)"
                            class="text-industrial-muted hover:text-semantic-red p-1.5 rounded-lg hover:bg-industrial-dark transition"
                            [title]="pay.tipoPago === PaymentTipo.CONDONACION_MORA ? 'Reversar Condonación' : 'Anular Abono'">
                      <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                  </div>

                </div>
              </div>

              <div *ngIf="getSortedPayments().length > 5" class="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-t border-industrial-border/60 bg-industrial-dark/50 text-[11px] font-mono">
                <span class="text-industrial-muted">
                  Mostrando {{ getVisiblePayments().length }} de {{ getSortedPayments().length }}
                </span>
                <div class="flex items-center gap-2">
                  <button *ngIf="visibleLimit() < getSortedPayments().length" type="button" (click)="showMorePayments()"
                          class="px-2.5 py-1 rounded-md bg-industrial-surface border border-industrial-border hover:border-caterpillar/50 text-caterpillar font-bold uppercase text-[10px] transition">
                    Ver más (+{{ getSortedPayments().length - visibleLimit() > 10 ? 10 : getSortedPayments().length - visibleLimit() }})
                  </button>
                  <button *ngIf="visibleLimit() + 10 < getSortedPayments().length" type="button" (click)="showAllPayments()"
                          class="px-2.5 py-1 rounded-md bg-industrial-surface border border-industrial-border hover:border-caterpillar/40 text-industrial-muted hover:text-white font-bold uppercase text-[10px] transition">
                    Ver todos
                  </button>
                  <button *ngIf="visibleLimit() > 5" type="button" (click)="resetVisiblePayments()"
                          class="px-2.5 py-1 rounded-md bg-industrial-surface border border-industrial-border hover:border-caterpillar/40 text-industrial-muted hover:text-white font-bold uppercase text-[10px] transition">
                    Mostrar menos
                  </button>
                </div>
              </div>
            </div>
          </div>

        </div>
      </div>

      <!-- FINAL ACTION BUTTONS -->
      <div class="flex flex-col md:flex-row gap-3 pt-2 w-full max-w-sm mx-auto">
        <button (click)="goBack.emit()" 
                [disabled]="isExporting"
                class="flex-1 bg-industrial-surface border border-industrial-border text-white text-xs font-bold py-3.5 rounded-xl uppercase tracking-wider hover:border-caterpillar/40 hover:text-caterpillar transition-colors disabled:opacity-50">
          Cerrar y Volver
        </button>
        <button (click)="openExportModal()" 
                [disabled]="isExporting"
                class="flex-1 bg-caterpillar text-industrial-black text-xs font-black py-3.5 rounded-xl uppercase tracking-wider hover:bg-caterpillar-dark transition-colors flex items-center justify-center gap-2 shadow-lg shadow-caterpillar/20 disabled:opacity-50 disabled:cursor-not-allowed">
          <ng-container *ngIf="!isExporting">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.684 10.742l4.63-2.315a1.5 1.5 0 11.536.536l-4.63 2.315a1.5 1.5 0 11-.536-.536zm0 2.516l4.63 2.315a1.5 1.5 0 11-.536.536l-4.63-2.315a1.5 1.5 0 11.536-.536z" /></svg>
            Compartir
          </ng-container>
          <ng-container *ngIf="isExporting">
            <svg class="animate-spin -ml-1 mr-2 h-4 w-4 text-industrial-black" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
              <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
              <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
            </svg>
            Procesando...
          </ng-container>
        </button>
      </div>

      <!-- EXPORT PREVIEW MODAL -->
      <div *ngIf="showExportModal()" class="fixed inset-0 z-[200] bg-black/90 flex flex-col items-center p-4 py-8 md:py-12 backdrop-blur-sm overflow-y-auto">
        
        <h3 class="text-white font-black text-sm uppercase tracking-widest mb-4">Vista Previa de Exportación</h3>

        <!-- This is the exact ticket that will be screenshotted -->
        <div id="exportable-statement" class="bg-industrial-dark border border-industrial-border rounded-2xl p-6 w-full max-w-sm shadow-2xl relative overflow-hidden mb-6 flex-shrink-0 my-auto">
          <div class="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-caterpillar via-industrial-black to-caterpillar bg-[length:30px_8px]"></div>
          
          <div class="text-center mb-6">
            <img src="/assets/images/logo-header.webp" class="h-8 mx-auto mb-2" alt="Logo">
            <h3 class="text-caterpillar font-black uppercase tracking-tight text-sm">Estado de Cuenta</h3>
            <p class="text-industrial-muted text-[9px] uppercase font-mono tracking-widest mt-0.5">
              {{ loanService.settings()?.nombreNegocio || 'CAT-LOAN' }}
            </p>
          </div>

          <div class="space-y-4">
            <div class="bg-industrial-surface/50 border border-industrial-border/60 p-3 rounded-xl flex flex-col">
              <span class="text-industrial-muted text-[9px] uppercase font-mono">Cliente</span>
              <span class="text-white font-black text-base">{{ loan.clienteNombre }}</span>
              <span class="text-industrial-muted text-[10px] font-mono">{{ loan.clienteTelefono }}</span>
            </div>

            <div class="grid grid-cols-3 gap-2">
              <div class="bg-industrial-surface border border-industrial-border p-2 rounded-xl text-center">
                <span class="text-industrial-muted font-mono text-[8px] uppercase block">Préstamo</span>
                <span class="text-white font-black text-xs block mt-1">
                  {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ loan.totalAPagar | number:'1.0-0' }}
                </span>
              </div>
              <div class="bg-industrial-surface border border-industrial-border p-2 rounded-xl text-center">
                <span class="text-industrial-muted font-mono text-[8px] uppercase block">Abonado</span>
                <span class="text-semantic-emerald font-black text-xs block mt-1">
                  {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ getTotalAbonado() | number:'1.0-0' }}
                </span>
              </div>
              <div class="bg-industrial-surface border border-industrial-border p-2 rounded-xl text-center">
                <span class="text-industrial-muted font-mono text-[8px] uppercase block">Mora Pendiente</span>
                <span class="text-rose-400 font-black text-xs block mt-1">
                  {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ (loan.multasAcumuladas || 0) | number:'1.0-0' }}
                </span>
              </div>
            </div>

            <!-- PAYMENT PROGRESS BAR FOR EXPORT -->
            <div class="bg-industrial-surface border border-industrial-border p-3 rounded-xl mt-3">
              <div class="flex justify-between text-[8px] font-mono mb-1.5">
                <span class="text-industrial-muted uppercase">Progreso de Cuotas</span>
                <span class="text-white font-bold">Cuota {{ loan.cuotaActual }} de {{ loan.cuotasTotales }}</span>
              </div>
              <div class="w-full bg-industrial-dark h-2 rounded-full overflow-hidden border border-industrial-border">
                <div class="bg-caterpillar h-full rounded-full" [style.width.%]="getProgressPercentage()"></div>
              </div>
            </div>

            <div class="bg-caterpillar/10 border border-caterpillar/40 p-4 rounded-xl text-center mt-3">
              <span class="text-caterpillar font-mono text-[10px] uppercase font-bold block mb-1">Balance Restante</span>
              <span class="text-caterpillar font-black text-2xl tracking-tight block">
                {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ loan.balancePendiente | number:'1.0-0' }}
              </span>
            </div>
            
            <!-- MOVEMENTS LEDGER (CARDEX) FOR EXPORT -->
            <div *ngIf="loan.payments && loan.payments.length > 0" class="pt-4 border-t border-industrial-border/60 border-dashed mt-2">
              <span class="text-industrial-muted font-mono text-[9px] uppercase font-bold tracking-widest block mb-3 text-center">Últimos Movimientos</span>
              
              <div class="space-y-2">
                <div *ngFor="let pay of getSortedPayments() | slice:0:5" class="flex justify-between items-center text-[10px] font-mono border-b border-industrial-surface pb-2">
                  <div class="flex flex-col">
                    <span class="text-white">{{ pay.fechaPago | date:'dd/MM/yyyy' }}</span>
                    <span class="text-industrial-muted text-[8px] uppercase">
                      {{ pay.tipoPago === PaymentTipo.CONDONACION_MORA ? 'Condonación' : pay.tipoPago === PaymentTipo.PAGO_MORA ? 'Pago Mora' : 'Abono Cuota' }}
                      <span *ngIf="pay.metodoPago && pay.tipoPago !== PaymentTipo.CONDONACION_MORA">({{ pay.metodoPago }})</span>
                    </span>
                  </div>
                  <div [class]="pay.tipoPago === PaymentTipo.CONDONACION_MORA ? 'text-amber-400 font-bold' : pay.tipoPago === PaymentTipo.PAGO_MORA ? 'text-rose-400 font-bold' : 'text-semantic-emerald font-bold'">
                    {{ pay.tipoPago === PaymentTipo.CONDONACION_MORA ? '-' : pay.tipoPago === PaymentTipo.PAGO_MORA ? '' : '+' }}{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ pay.montoAbonado | number:'1.0-0' }}
                  </div>
                </div>
              </div>
              
              <div *ngIf="loan.payments.length > 5" class="text-center mt-2 text-[9px] text-industrial-muted italic">
                ... y {{ loan.payments.length - 5 }} movimientos anteriores
              </div>
            </div>
            
            <div class="text-center pt-2">
              <span class="text-[9px] text-industrial-muted font-mono uppercase">Emitido: {{ currentDate | date:'dd/MM/yyyy HH:mm' }}</span>
            </div>
          </div>
        </div>

        <div class="flex gap-3 w-full max-w-sm">
          <button (click)="showExportModal.set(false)" [disabled]="isExporting"
                  class="flex-1 bg-industrial-surface border border-industrial-border hover:border-caterpillar/40 text-white hover:text-caterpillar text-xs font-bold py-3.5 rounded-xl transition duration-150 uppercase tracking-wider">
            Cerrar y volver
          </button>
          <button (click)="exportAndShare('exportable-statement', false)" [disabled]="isExporting"
                  class="flex-[2] bg-caterpillar hover:bg-caterpillar-dark text-industrial-black font-black uppercase text-xs tracking-wider py-3.5 rounded-xl transition shadow-xl flex items-center justify-center gap-2">
            <span *ngIf="isExporting" class="animate-pulse">Generando...</span>
            <ng-container *ngIf="!isExporting">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.684 10.742l4.63-2.315a1.5 1.5 0 11.536.536l-4.63 2.315a1.5 1.5 0 11-.536-.536zm0 2.516l4.63 2.315a1.5 1.5 0 11-.536.536l-4.63-2.315a1.5 1.5 0 11.536-.536z" />
              </svg>
              Enviar WhatsApp
            </ng-container>
          </button>
        </div>
      </div>

      <!-- RECEIPT OVERLAY MODAL (Individual Payment) -->
      <div *ngIf="viewingReceipt" class="fixed inset-0 z-[150] bg-black/90 flex flex-col items-center justify-center p-4 backdrop-blur-sm">
        <div id="receipt-card" class="bg-industrial-dark border border-industrial-border rounded-2xl p-6 w-full max-w-sm shadow-2xl relative overflow-hidden">
          <div class="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-caterpillar via-industrial-black to-caterpillar bg-[length:30px_8px]"></div>
          
          <div class="text-center mb-6">
            <img src="/assets/images/logo-header.webp" class="h-10 mx-auto mb-2 opacity-80" alt="Logo">
            <h3 class="text-white font-black uppercase tracking-tight text-lg">Recibo de Abono</h3>
            <p class="text-industrial-muted text-[10px] uppercase font-mono">
              {{ loanService.settings()?.nombreNegocio || 'CAT-LOAN' }}
            </p>
          </div>

          <div class="space-y-3 mb-6">
            <div class="flex justify-between border-b border-industrial-border/30 pb-2">
              <span class="text-industrial-muted text-xs">Recibo:</span>
              <span class="text-white font-mono text-xs">{{ viewingReceipt.numeroRecibo }}</span>
            </div>
            <div class="flex justify-between border-b border-industrial-border/30 pb-2">
              <span class="text-industrial-muted text-xs">Fecha:</span>
              <span class="text-white font-mono text-xs">{{ viewingReceipt.fechaPago | date:'dd/MM/yyyy HH:mm' }}</span>
            </div>
            <div class="flex justify-between border-b border-industrial-border/30 pb-2">
              <span class="text-industrial-muted text-xs">Cliente:</span>
              <span class="text-white font-mono text-xs truncate max-w-[150px]">{{ loan.clienteNombre }}</span>
            </div>
            <div *ngIf="viewingReceipt.referenciaPago" class="flex justify-between border-b border-industrial-border/30 pb-2">
              <span class="text-industrial-muted text-xs">Referencia:</span>
              <span class="text-caterpillar font-mono text-xs font-bold">{{ viewingReceipt.referenciaPago }}</span>
            </div>
            <div *ngIf="viewingReceipt.comprobanteUrl" class="flex justify-between items-center border-b border-industrial-border/30 pb-2">
              <span class="text-industrial-muted text-xs">Comprobante:</span>
              <button type="button" (click)="previewComprobanteUrl.set(viewingReceipt.comprobanteUrl)"
                      class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 hover:border-emerald-400/60 text-[10px] font-bold uppercase tracking-wide whitespace-nowrap transition">
                <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
                Ver foto
              </button>
            </div>
            <div class="flex justify-between pt-2">
              <span class="text-industrial-muted font-bold text-xs uppercase">Monto Recibido:</span>
              <span class="text-caterpillar font-black text-sm">
                {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ viewingReceipt.montoAbonado | number:'1.0-0' }}
              </span>
            </div>
          </div>

          <div class="flex gap-2">
            <button (click)="closeReceipt()" class="flex-1 bg-industrial-surface border border-industrial-border hover:border-caterpillar/40 text-white hover:text-caterpillar text-xs font-bold py-2.5 rounded-lg uppercase transition">Cerrar y volver</button>
            <button (click)="exportAndShare('receipt-card', true)" [disabled]="isExporting" class="flex-1 bg-caterpillar text-industrial-black text-xs font-black py-2.5 rounded-lg uppercase">
              {{ isExporting ? 'Generando...' : 'Compartir' }}
            </button>
          </div>
        </div>
      </div>

      <!-- CONFIRMATION MODAL -->
      <div *ngIf="confirmModalConfig()" class="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm">
        <div class="bg-industrial-dark border border-industrial-border rounded-2xl p-6 w-full max-w-sm shadow-2xl relative overflow-hidden">
          <div class="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-caterpillar via-industrial-black to-caterpillar bg-[length:30px_8px]"></div>
          
          <h3 class="text-white font-black uppercase tracking-tight text-lg mt-2 mb-2">
            {{ confirmModalConfig()?.title }}
          </h3>
          <p class="text-industrial-muted text-sm mb-6">
            {{ confirmModalConfig()?.message }}
          </p>
          
          <div class="flex gap-3">
            <button (click)="confirmModalConfig.set(null)" class="flex-1 bg-industrial-surface border border-industrial-border hover:border-caterpillar/40 text-white hover:text-caterpillar text-xs font-bold py-3 rounded-lg transition duration-150 uppercase tracking-wider">
              Cerrar y volver
            </button>
            <button (click)="executeConfirmAction()" [class]="confirmModalConfig()?.danger ? 'bg-semantic-red hover:bg-red-600 text-white' : 'bg-caterpillar hover:bg-caterpillar-dark text-industrial-black'" class="flex-1 font-black uppercase text-xs tracking-wider py-3 rounded-lg transition duration-150">
              Confirmar
            </button>
          </div>
        </div>
      </div>

      <!-- COMPROBANTE PREVIEW MODAL -->
      <div *ngIf="previewComprobanteUrl()" (click)="previewComprobanteUrl.set(null)"
           class="fixed inset-0 z-[110] bg-black/90 flex items-center justify-center p-4 backdrop-blur-sm">
        <div (click)="$event.stopPropagation()" class="bg-industrial-dark border border-industrial-border rounded-2xl p-4 max-w-md w-full space-y-3">
          <div class="flex items-center justify-between">
            <span class="text-xs font-black text-white uppercase tracking-wider">Comprobante de Pago</span>
            <button (click)="previewComprobanteUrl.set(null)" class="text-industrial-muted hover:text-caterpillar text-sm font-bold px-2">✕</button>
          </div>
          <img [src]="previewComprobanteUrl()" alt="Comprobante de pago" class="w-full max-h-[70vh] object-contain rounded-lg border border-industrial-border bg-black">
        </div>
      </div>

  `
})
export class LoanStatementComponent {
  viewingReceipt: any = null;
  previewComprobanteUrl = signal<string | null>(null);
  visibleLimit = signal<number>(5);
  isExporting = false;

  getSortedPayments(): any[] {
    const list = this.loan?.payments || [];
    return [...list].sort((a, b) => new Date(b.fechaPago).getTime() - new Date(a.fechaPago).getTime());
  }

  getVisiblePayments(): any[] {
    return this.getSortedPayments().slice(0, this.visibleLimit());
  }

  showMorePayments() {
    this.visibleLimit.update(v => v + 10);
  }

  showAllPayments() {
    this.visibleLimit.set(this.getSortedPayments().length);
  }

  resetVisiblePayments() {
    this.visibleLimit.set(5);
  }

  viewReceipt(pay: any) {
    this.viewingReceipt = pay;
  }

  closeReceipt() {
    this.viewingReceipt = null;
  }

  openExportModal() {
    this.currentDate = new Date();
    this.showExportModal.set(true);
  }

  async exportAndShare(elementId: string, isIndividualReceipt: boolean) {
    try {
      this.isExporting = true;
      await this.shareService.shareElementAsImage({
        elementId,
        phone: this.loan.clienteTelefono,
        fileName: isIndividualReceipt ? `Recibo_${this.loan.clienteNombre}.png` : `EstadoCuenta_${this.loan.clienteNombre}.png`,
        title: isIndividualReceipt ? 'Recibo de Abono Oficial' : 'Estado de Cuenta',
        backgroundColor: '#1E1E1E',
        buildMessage: (imageUrl) => {
          const moneda = this.loanService.settings()?.monedaSimbolo || '₡';
          const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
          const mora = Number(this.loan.multasAcumuladas || 0);
          const saldo = Number(this.loan.balancePendiente || 0);
          if (isIndividualReceipt) {
            return `*RECIBO DE ABONO OFICIAL*\nCliente: ${this.loan?.clienteNombre}\nMonto: ${moneda}${fmt(Number(this.viewingReceipt.montoAbonado || 0))}\nVer recibo aquí: ${imageUrl}`;
          }
          const moraNote = mora > 0 ? ` (incluye ${moneda}${fmt(mora)} de mora)` : '';
          return `Hola ${this.loan.clienteNombre}, adjunto envío tu estado de cuenta actualizado. Saldo pendiente: ${moneda}${fmt(saldo)}${moraNote}: ${imageUrl}`;
        },
        successToast: isIndividualReceipt ? 'Recibo enviado a WhatsApp.' : 'Estado de cuenta enviado.'
      });
    } catch (error) {
      console.error('Error sharing:', error);
      this.toastService.error('Error al generar la imagen para compartir');
    } finally {
      this.isExporting = false;
    }
  }

  Role = Role;
  PaymentMethod = PaymentMethod;
  PaymentTipo = PaymentTipo;
  loanService = inject(LoanService);
  clientService = inject(ClientService);
  private shareService = inject(ShareService);
  toastService = inject(ToastService);

  @Input({ required: true }) loan!: Loan;
  @Input() lastPayment: Payment | null = null;
  @Output() goBack = new EventEmitter<void>();
  @Output() close = new EventEmitter<void>();

  showExportModal = signal(false);
  showAsReceipt = signal(false);
  currentDate = new Date();
  isUploadingDoc = false;
  confirmModalConfig = signal<{ title: string; message: string; action: () => void; danger?: boolean } | null>(null);

  Number = Number;

  getCleanPhone(phone: string | undefined | null): string {
    let clean = (phone || '').replace(/\D/g, '');
    if (clean.length === 8) {
      clean = '506' + clean;
    }
    return clean;
  }

  getTotalAbonado(): number {
    if (!this.loan.payments) return 0;
    return this.loan.payments
      .filter(p => p.tipoPago !== PaymentTipo.CONDONACION_MORA && p.tipoPago !== PaymentTipo.PAGO_MORA)
      .reduce((sum, p) => sum + Number(p.montoAbonado), 0);
  }

  getMorasPagadas(): number {
    if (!this.loan.payments) return 0;
    return this.loan.payments
      .filter(p => p.tipoPago === PaymentTipo.PAGO_MORA)
      .reduce((sum, p) => sum + Number(p.montoAbonado), 0);
  }

  getProgressPercentage(): number {
    if (!this.loan.cuotasTotales || this.loan.cuotasTotales <= 0) return 0;
    return Math.min(100, Math.round((this.loan.cuotaActual / this.loan.cuotasTotales) * 100));
  }

  confirmReversarCondonacion(paymentId?: string) {
    this.confirmModalConfig.set({
      title: 'Reversar Condonación de Mora',
      message: `¿Está seguro de que desea anular la condonación otorgada a ${this.loan.clienteNombre}? La mora acumulada se recalculará automáticamente.`,
      danger: true,
      action: async () => {
        try {
          const res = await this.loanService.reversarCondonacion(this.loan.id, paymentId);
          this.toastService.success(res.message || 'Condonación reversada correctamente');
          const updated = this.loanService.loans().find(l => l.id === this.loan.id);
          if (updated) {
            this.loan = updated;
          }
        } catch (err: any) {
          this.toastService.error(err.error?.error || 'Error al reversar la condonación');
        }
      }
    });
  }

  async onDeletePayment(paymentId: string) {
    this.confirmModalConfig.set({
      title: 'Eliminar Abono',
      message: '¿Está seguro de que desea eliminar este abono? El saldo se recalculará automáticamente.',
      danger: true,
      action: async () => {
        try {
          await this.loanService.deletePayment(this.loan.id, paymentId);
          this.toastService.success('Abono eliminado correctamente');

          const updated = this.loanService.loans().find(l => l.id === this.loan.id);
          if (updated) {
            this.loan = updated;
            this.lastPayment = null;
          }
        } catch (err: any) {
          this.toastService.error(err.error?.error || 'No se pudo eliminar el abono');
        }
      }
    });
  }

  executeConfirmAction() {
    const action = this.confirmModalConfig()?.action;
    if (action) {
      action();
      this.confirmModalConfig.set(null);
    }
  }


}
