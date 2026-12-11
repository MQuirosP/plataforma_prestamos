import { Component, OnInit, inject, signal, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LoanService, Loan, Payment, Role, PaymentMethod, FineFrequency, LoanStatus, LoanModalidad, LoanFrecuencia, PaymentTipo } from '../services/loan.service';
import { ClientService } from '../services/client.service';
import { ToastService } from '../services/toast.service';
import { ShareService } from '../services/share.service';

import { AdminService } from '../services/admin.service';
import { NumericStepperComponent } from '../shared/numeric-stepper/numeric-stepper.component';
import { formatNextPaymentDate, getWeekdayInTimezone, getDateStringInTimezone, getDueDateListFrontend, getLoanPortfolioStatus } from '../utils/date-utils';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, NumericStepperComponent],
  template: `
    <div class="min-h-full bg-industrial-black text-industrial-light pb-24 font-sans select-none">

      <!-- Main Layout container -->
      <main class="max-w-md md:max-w-xl mx-auto px-4 mt-6">
        
        <!-- KPI Cards Grid (Skeleton during loading) -->
        <section *ngIf="loanService.loading()" class="grid grid-cols-3 gap-3 mb-6 animate-pulse">
          <div *ngFor="let item of [1, 2, 3]" class="bg-industrial-dark border border-industrial-border p-3 rounded-xl flex flex-col justify-between h-16">
            <div class="h-2.5 w-16 bg-industrial-surface rounded"></div>
            <div class="h-4 w-20 bg-industrial-surface rounded mt-2"></div>
          </div>
        </section>

        <section *ngIf="!loanService.loading() && loanService.currentUser()?.rol !== Role.COBRADOR" class="grid grid-cols-3 gap-3 mb-6">
          <div (click)="openKpiModal('cartera')" title="Ver desglose de cartera activa y riesgo"
               class="bg-industrial-dark border border-industrial-border p-3 rounded-xl flex flex-col justify-between hover:border-caterpillar transition duration-150 group cursor-pointer">
            <span class="text-[10px] text-industrial-muted uppercase font-mono group-hover:text-caterpillar transition">En la Calle</span>
            <span class="text-sm font-black text-white mt-1">
              {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ capitalEnCalle() | number:'1.0-0' }}
            </span>
          </div>
          <div (click)="openKpiModal('flujo')" title="Ver flujo de caja y recaudación"
               class="bg-industrial-dark border border-industrial-border p-3 rounded-xl flex flex-col justify-between hover:border-caterpillar transition duration-150 group cursor-pointer">
            <span class="text-[10px] text-industrial-muted uppercase font-mono group-hover:text-caterpillar transition">Esta Semana</span>
            <span class="text-sm font-black text-caterpillar mt-1">
              {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ porCobrarEstaSemana() | number:'1.0-0' }}
            </span>
          </div>
          <div (click)="openKpiModal('rendimiento')" title="Ver rentabilidad y ganancias"
               class="bg-industrial-dark border border-industrial-border p-3 rounded-xl flex flex-col justify-between hover:border-caterpillar transition duration-150 group cursor-pointer">
            <span class="text-[10px] text-industrial-muted uppercase font-mono group-hover:text-caterpillar transition">Rendimiento</span>
            <span class="text-sm font-black text-semantic-emerald mt-1">
              {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ rendimientoEstimado() | number:'1.0-0' }}
            </span>
          </div>
        </section>

        <!-- KPIs operativos para COBRADOR (sin exponer rendimiento global del dueño) -->
        <section *ngIf="!loanService.loading() && loanService.currentUser()?.rol === Role.COBRADOR" class="grid grid-cols-3 gap-3 mb-6">
          <div (click)="openMiCajaModal()" title="Ver desglose de mi caja y liquidaciones"
               class="bg-industrial-dark border border-industrial-border p-3 rounded-xl flex flex-col justify-between hover:border-emerald-500 transition duration-150 group cursor-pointer">
            <span class="text-[10px] text-industrial-muted uppercase font-mono group-hover:text-emerald-400 transition">Mi Caja</span>
            <span class="text-sm font-black text-emerald-400 mt-1">
              {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ miCajaTotal() | number:'1.0-0' }}
            </span>
          </div>
          <div (click)="activeTab.set('atrasados')"
               class="bg-industrial-dark border border-industrial-border p-3 rounded-xl flex flex-col justify-between hover:border-semantic-red transition duration-150 group cursor-pointer">
            <span class="text-[10px] text-industrial-muted uppercase font-mono group-hover:text-semantic-red transition">Atrasados</span>
            <span class="text-sm font-black text-semantic-red mt-1">
              {{ atrasadosCount() }}
            </span>
          </div>
          <div (click)="activeTab.set('hoy')"
               class="bg-industrial-dark border border-industrial-border p-3 rounded-xl flex flex-col justify-between hover:border-caterpillar transition duration-150 group cursor-pointer">
            <span class="text-[10px] text-industrial-muted uppercase font-mono group-hover:text-caterpillar transition">Hoy / Al Día</span>
            <span class="text-sm font-black text-white mt-1">
              {{ hoyCount() + alDiaCount() }}
            </span>
          </div>
        </section>

        <!-- Acciones Rápidas (Directorio / Equipo) -->
        <section *ngIf="loanService.currentUser()?.rol !== Role.COBRADOR" class="grid grid-cols-2 gap-3 mb-6">
          <button (click)="openClientsDirectory.emit()" class="bg-industrial-dark border border-industrial-border hover:border-caterpillar/40 rounded-xl p-3 flex items-center justify-center gap-2.5 group transition-all duration-300 shadow-md">
             <svg class="w-5 h-5 text-industrial-muted group-hover:text-caterpillar transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" /></svg>
             <span class="text-xs font-bold text-white group-hover:text-caterpillar transition-colors uppercase tracking-wider">Directorio</span>
          </button>
          <button (click)="openCobradoresModal()" class="bg-industrial-dark border border-industrial-border hover:border-emerald-500/40 rounded-xl p-3 flex items-center justify-center gap-2.5 group transition-all duration-300 shadow-md">
             <svg class="w-5 h-5 text-industrial-muted group-hover:text-emerald-500 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" /></svg>
             <span class="text-xs font-bold text-white group-hover:text-emerald-500 transition-colors uppercase tracking-wider">Equipo</span>
          </button>
        </section>

        <!-- Buscador rápido en el muro de cobranza -->
        <div class="relative mb-3">
          <svg class="w-4 h-4 text-industrial-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path>
          </svg>
          <input type="text" [(ngModel)]="searchQuery" placeholder="Buscar cliente por nombre, teléfono o cédula..."
                 class="w-full bg-industrial-dark border border-industrial-border rounded-xl py-2.5 pl-10 pr-8 text-white text-xs focus:outline-none focus:border-caterpillar transition">
          <button *ngIf="searchQuery" (click)="searchQuery = ''" type="button"
                  class="absolute right-3 top-1/2 -translate-y-1/2 text-industrial-muted hover:text-white text-xs font-bold">✕</button>
        </div>

        <!-- Dynamic Cobranza Wall Selector Tabs (Sleek horizontal chips) -->
        <div (wheel)="onWheelScroll($event)" class="flex items-center gap-2 overflow-x-auto pb-3 pt-1 scrollbar-none whitespace-nowrap">
          <button 
            (click)="activeTab.set('atrasados')"
            [class]="'shrink-0 px-4 py-2 rounded-full text-[11px] font-bold uppercase transition border ' + 
              (activeTab() === 'atrasados' ? 'bg-semantic-red/20 text-semantic-red border-semantic-red/80' : 'bg-industrial-surface/40 text-industrial-muted border-industrial-border/60 hover:text-caterpillar hover:border-caterpillar/30')"
          >
            Atrasados <span class="ml-1 px-1.5 py-0.2 rounded-full bg-industrial-dark text-[9px] font-mono">{{ atrasadosCount() }}</span>
          </button>
          <button 
            (click)="activeTab.set('hoy')"
            [class]="'shrink-0 px-4 py-2 rounded-full text-[11px] font-bold uppercase transition border ' + 
              (activeTab() === 'hoy' ? 'bg-caterpillar/20 text-caterpillar border-caterpillar/80' : 'bg-industrial-surface/40 text-industrial-muted border-industrial-border/60 hover:text-caterpillar hover:border-caterpillar/30')"
          >
            Vencen Hoy <span class="ml-1 px-1.5 py-0.2 rounded-full bg-industrial-dark text-[9px] font-mono">{{ hoyCount() }}</span>
          </button>
          <button 
            (click)="activeTab.set('dia')"
            [class]="'shrink-0 px-4 py-2 rounded-full text-[11px] font-bold uppercase transition border ' + 
              (activeTab() === 'dia' ? 'bg-white text-industrial-black border-white' : 'bg-industrial-surface/40 text-industrial-muted border-industrial-border/60 hover:text-caterpillar hover:border-caterpillar/30')"
          >
            Al Día <span class="ml-1 px-1.5 py-0.2 rounded-full bg-industrial-dark text-white text-[9px] font-mono">{{ alDiaCount() }}</span>
          </button>
          <button 
            (click)="activeTab.set('pagados')"
            [class]="'shrink-0 px-4 py-2 rounded-full text-[11px] font-bold uppercase transition border ' + 
              (activeTab() === 'pagados' ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/70' : 'bg-industrial-surface/40 text-industrial-muted border-industrial-border/60 hover:text-emerald-400 hover:border-emerald-500/30')"
          >
            Cancelados <span class="ml-1 px-1.5 py-0.2 rounded-full bg-industrial-dark text-emerald-400 text-[9px] font-mono">{{ pagadosCount() }}</span>
          </button>
        </div>

        <!-- Row 2: Days of the week filter (Sleek horizontal chips, shown only on 'atrasados' or 'dia' tabs) -->
        <div *ngIf="activeTab() !== 'hoy' && activeTab() !== 'pagados'" (wheel)="onWheelScroll($event)" class="flex items-center gap-2 overflow-x-auto pb-3 pt-1 mb-2 scrollbar-none border-t border-industrial-border/30 pt-3 whitespace-nowrap">
          <button 
            (click)="activeDayFilter.set('TODO')"
            [class]="'shrink-0 px-3 py-1.5 rounded-full text-[10px] font-bold uppercase transition border ' + 
              (activeDayFilter() === 'TODO' ? 'bg-white text-industrial-black border-white' : 'bg-industrial-surface/30 text-industrial-muted border-industrial-border/40 hover:text-caterpillar hover:border-caterpillar/30')"
          >
            Todos los Días <span class="ml-1 px-1.5 py-0.2 rounded-full bg-industrial-dark text-white text-[8px] font-mono">{{ getLoansCountForDay('TODO') }}</span>
          </button>
          <button 
            *ngFor="let day of [
              { key: '1', label: 'Lunes' },
              { key: '2', label: 'Martes' },
              { key: '3', label: 'Miércoles' },
              { key: '4', label: 'Jueves' },
              { key: '5', label: 'Viernes' },
              { key: '6', label: 'Sábado' },
              { key: '7', label: 'Domingo' }
            ]"
            (click)="activeDayFilter.set(day.key)"
            [class]="'shrink-0 px-3 py-1.5 rounded-full text-[10px] font-bold uppercase transition border ' + 
              (activeDayFilter() === day.key ? 'bg-caterpillar/20 text-caterpillar border-caterpillar/80' : 'bg-industrial-surface/30 text-industrial-muted border-industrial-border/40 hover:text-caterpillar hover:border-caterpillar/30')"
          >
            {{ day.label }} <span class="ml-1 px-1.5 py-0.2 rounded-full bg-industrial-dark text-[8px] font-mono">{{ getLoansCountForDay(day.key) }}</span>
          </button>
        </div>

        <!-- Cobranza Wall List -->
        <section class="space-y-3">
          <!-- Premium Skeleton List while loading loans -->
          <div *ngIf="loanService.loading()" class="space-y-3">
            <div *ngFor="let item of [1, 2, 3]" class="bg-industrial-dark border border-industrial-border rounded-xl p-4 space-y-3 animate-pulse">
              <div class="flex justify-between items-start gap-2">
                <div class="space-y-2">
                  <div class="flex items-center gap-2">
                    <div class="h-4 w-28 bg-industrial-surface rounded"></div>
                    <div class="h-4 w-16 bg-industrial-surface/70 rounded"></div>
                  </div>
                  <div class="h-3 w-24 bg-industrial-surface/60 rounded"></div>
                </div>
                <div class="space-y-1.5 text-right">
                  <div class="h-3 w-14 bg-industrial-surface/60 rounded ml-auto"></div>
                  <div class="h-5 w-24 bg-industrial-surface rounded ml-auto"></div>
                </div>
              </div>
              <div class="grid grid-cols-3 gap-2 pt-2 border-t border-industrial-border/50">
                <div class="h-7 bg-industrial-surface/50 rounded"></div>
                <div class="h-7 bg-industrial-surface/50 rounded"></div>
                <div class="h-7 bg-industrial-surface/50 rounded"></div>
              </div>
              <div class="flex items-center gap-2 pt-1">
                <div class="h-8 flex-1 bg-industrial-surface rounded-lg"></div>
                <div class="h-8 flex-1 bg-industrial-surface/80 rounded-lg"></div>
                <div class="h-8 w-8 bg-industrial-surface/60 rounded-lg"></div>
                <div class="h-8 w-8 bg-industrial-surface/60 rounded-lg"></div>
                <div class="h-8 w-8 bg-industrial-surface/60 rounded-lg"></div>
              </div>
            </div>
          </div>

          <div *ngIf="!loanService.loading() && filteredLoans().length === 0" class="text-center py-10 bg-industrial-dark/50 border border-dashed border-industrial-border rounded-xl">
            <p class="text-xs text-industrial-muted">Sin clientes registrados en esta categoría</p>
          </div>

          <ng-container *ngIf="!loanService.loading()">
            <div *ngFor="let loan of filteredLoans()" 
                 class="bg-industrial-dark border border-industrial-border rounded-xl p-4 transition-all duration-200 hover:border-caterpillar/30">
            <div class="flex justify-between items-start mb-2">
              <div>
                <div class="flex items-center gap-1.5 flex-wrap">
                  <h3 class="font-extrabold text-white text-base leading-tight">{{ loan.clienteNombre }}</h3>
                  <span *ngIf="loan.modalidad === 'ALQUILER'" class="px-1.5 py-0.5 rounded text-[8px] font-bold uppercase font-mono tracking-wider bg-caterpillar/20 text-caterpillar border border-caterpillar/30">Alquiler</span>
                  <span *ngIf="loan.modalidad !== 'ALQUILER'" class="px-1.5 py-0.5 rounded text-[8px] font-bold uppercase font-mono tracking-wider bg-industrial-surface border border-industrial-border text-industrial-muted">Tradicional</span>
                </div>
                <span class="text-xs text-industrial-muted font-mono">{{ loan.clienteTelefono }}</span>
              </div>
              <div class="text-right">
                <span class="text-xs text-industrial-muted font-mono block">{{ loan.modalidad === 'ALQUILER' ? 'Saldo Capital' : 'Pendiente' }}</span>
                <span class="text-sm font-black text-white block">
                  {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ loan.balancePendiente | number:'1.0-0' }}
                </span>
              </div>
            </div>

            <!-- Mora Acumulada Warning & Condonación Button -->
            <div *ngIf="loan.multasAcumuladas && loan.multasAcumuladas > 0" class="mt-2.5 px-3 py-1.5 rounded-lg bg-red-950/30 border border-semantic-red/40 flex items-center justify-between gap-2 text-xs">
              <div class="flex items-center gap-1.5 text-semantic-red font-semibold">
                <svg class="w-4 h-4 shrink-0 fill-current" viewBox="0 0 20 20">
                  <path fill-rule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clip-rule="evenodd"/>
                </svg>
                <span>Mora acumulada: <strong>{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ loan.multasAcumuladas | number:'1.0-0' }}</strong></span>
              </div>
              <button *ngIf="loanService.currentUser()?.rol !== Role.COBRADOR"
                      (click)="openCondonarModal(loan)"
                      class="px-2.5 py-1 rounded bg-caterpillar/20 hover:bg-caterpillar text-caterpillar hover:text-industrial-black text-[11px] font-bold border border-caterpillar/40 transition duration-150 shrink-0">
                🎁 Condonar
              </button>
            </div>

            <!-- Mora Condonada Badge & Reversar Button -->
            <div *ngIf="loan.montoCondonado && loan.montoCondonado > 0" class="mt-2 px-3 py-1.5 rounded-lg bg-amber-950/40 border border-amber-500/40 flex items-center justify-between gap-2 text-xs">
              <div class="flex items-center gap-1.5 text-amber-400 font-semibold">
                <span>🎁 Mora condonada: <strong>{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ loan.montoCondonado | number:'1.0-0' }}</strong></span>
              </div>
              <button *ngIf="loanService.currentUser()?.rol !== Role.COBRADOR"
                      (click)="confirmReversarCondonacion(loan)"
                      title="Reversar / Anular condonación de mora"
                      class="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-industrial-black text-[10px] font-bold border border-amber-500/40 transition duration-150 shrink-0">
                Reversar
              </button>
            </div>

            <!-- Client Info Meta Grid -->
            <div class="grid grid-cols-3 gap-2 mt-3 pt-3 border-t border-industrial-border/60 text-[11px] leading-tight">

              <div>
                <span class="text-industrial-muted block">Progreso:</span>
                <span class="text-white font-bold block">
                  {{ loan.modalidad === 'ALQUILER' ? 'Renta pagadas: ' + loan.cuotaActual : 'Cuota ' + loan.cuotaActual + '/' + loan.cuotasTotales }}
                </span>
              </div>
              <div class="text-center">
                <span class="text-industrial-muted block">Siguiente Abono:</span>
                <span class="text-white font-bold block truncate" [title]="getNextPaymentDate(loan)">
                  {{ getNextPaymentDate(loan) }}
                </span>
              </div>
              <div class="text-right">
                <span class="text-industrial-muted block">
                  Cuota {{ loan.frecuenciaPago === 'SEMANAL' ? 'Semanal' : loan.frecuenciaPago === 'QUINCENAL' ? 'Quincenal' : 'Mensual' }}:
                </span>
                <span class="text-caterpillar font-bold block">
                  {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ loan.cuotaSemanal | number:'1.0-0' }}
                </span>
              </div>
            </div>

            <!-- Action buttons: WhatsApp message, Edit, Delete, Statement Details -->
            <div class="flex items-center gap-2 mt-4">
              <button (click)="openStatement(loan)" 
                      class="flex-1 bg-industrial-surface hover:bg-industrial-border border border-industrial-border text-[11px] text-white py-2 rounded-lg font-bold transition duration-150">
                Estado Cuenta
              </button>
              
              <button *ngIf="loan.estado !== LoanStatus.PAID"
                      (click)="openAbonoModal(loan)" 
                      class="flex-1 bg-caterpillar hover:bg-caterpillar-dark text-industrial-black text-[11px] py-2 rounded-lg font-bold transition duration-150">
                Registrar Abono
              </button>
              <button *ngIf="loan.estado === LoanStatus.PAID && loanService.currentUser()?.rol !== Role.COBRADOR"
                      (click)="openCreateLoan.emit(loan)"
                      class="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] py-2 rounded-lg font-bold transition duration-150">
                Renovar Préstamo
              </button>

              <!-- Edit button (Lender-Only, blocked for Cobradores) -->
              <button *ngIf="loanService.currentUser()?.rol !== Role.COBRADOR"
                      (click)="openEditLoan.emit(loan)" 
                      title="Editar Préstamo"
                      class="w-9 h-9 bg-industrial-surface hover:bg-industrial-border border border-industrial-border text-caterpillar flex items-center justify-center rounded-lg transition duration-150">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4.5 w-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
              </button>


              <!-- Delete button (Lender-Only) -->
              <button *ngIf="loanService.currentUser()?.rol !== Role.COBRADOR"
                      (click)="performDeleteLoan(loan)" 
                      title="Eliminar Préstamo"
                      class="w-9 h-9 bg-red-950/20 hover:bg-red-900/40 border border-semantic-red/30 text-semantic-red flex items-center justify-center rounded-lg transition duration-150">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4.5 w-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.892-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
              
              <button type="button" (click)="sendWhatsappReminder(loan)"
                 title="Enviar WhatsApp"
                 class="w-9 h-9 bg-emerald-600/20 hover:bg-emerald-600/40 text-semantic-emerald flex items-center justify-center rounded-lg border border-semantic-emerald/30 transition duration-150">
                <svg class="h-4.5 w-4.5 fill-current" viewBox="0 0 24 24">
                  <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946C.06 5.348 5.397.01 12.008.01c3.202.001 6.212 1.246 8.477 3.513 2.262 2.268 3.507 5.28 3.505 8.484-.004 6.657-5.34 11.997-11.953 11.997-2.005-.001-3.973-.502-5.724-1.455L0 24zm6.59-4.846c1.6.95 3.498 1.45 5.429 1.451 5.517 0 10.005-4.486 10.008-10.007.002-2.673-1.037-5.188-2.928-7.081-1.892-1.892-4.408-2.934-7.083-2.935-5.52 0-10.007 4.488-10.01 10.01-.001 1.916.498 3.793 1.448 5.378L1.745 22.25l6.559-1.722L6.647 19.15z"/>
                </svg>
              </button>
            </div>
          </div>
          </ng-container>
        </section>
      </main>

      <!-- FAB: Floating Action Button (mobile only, hidden for COBRADOR) -->
      <button *ngIf="loanService.currentUser()?.rol !== Role.COBRADOR"
              (click)="openCreateModal()"
              [class]="'fixed right-5 z-40 md:hidden bg-caterpillar hover:bg-caterpillar-dark text-industrial-black w-14 h-14 rounded-full shadow-xl flex items-center justify-center transition-all duration-200 active:scale-95 ' + 
                (loanService.currentUser()?.isImpersonating ? 'bottom-32' : 'bottom-6')"
              title="Agregar Préstamo"
              style="box-shadow: 0 4px 24px 0 rgba(255, 193, 7, 0.45);">
        <svg xmlns="http://www.w3.org/2000/svg" class="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M12 4v16m8-8H4" />
        </svg>
      </button>

      <!-- MODAL 2: Add Payment / Abono -->
      <div *ngIf="showAbonoModal()" (click)="showAbonoModal.set(false)" class="fixed inset-0 z-50 bg-black/80 flex items-end sm:items-center justify-center sm:p-4 backdrop-blur-sm overscroll-contain">
        <div (click)="$event.stopPropagation()" class="bg-industrial-dark w-full max-w-md rounded-t-2xl sm:rounded-2xl border-t sm:border border-industrial-border p-6 pb-8 max-h-[92vh] overflow-y-auto overscroll-contain">
          <div class="flex justify-between items-center mb-4">
            <h2 class="text-lg font-black text-white uppercase tracking-tight">Registrar Abono</h2>
            <button (click)="showAbonoModal.set(false)" class="text-industrial-muted hover:text-caterpillar">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div *ngIf="selectedLoanForAbono" class="space-y-4">
            <div class="bg-industrial-surface p-4 rounded-xl border border-industrial-border">
              <div class="flex justify-between text-xs text-industrial-muted">
                <span>Cliente:</span>
                <span>Balance Pendiente:</span>
              </div>
              <div class="flex justify-between mt-1 items-end">
                <span class="text-white font-extrabold text-sm">{{ selectedLoanForAbono.clienteNombre }}</span>
                <span class="text-caterpillar font-black text-base">
                  {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ selectedLoanForAbono.balancePendiente | number:'1.0-0' }}
                </span>
              </div>
            </div>

            <form (submit)="onSubmitAbono($event)" class="space-y-4">
              <div>
                <label class="block text-xs text-industrial-muted uppercase font-mono mb-1">Monto a Abonar</label>
                <app-numeric-stepper [(ngModel)]="abonoMonto" name="abonoMonto" [required]="true" [min]="0" [step]="1000"></app-numeric-stepper>
                
                <!-- Smart Quick-Select Presets -->
                <div *ngIf="selectedLoanForAbono" class="space-y-1.5 mt-2.5">
                  <span class="text-[10px] text-industrial-muted uppercase font-mono block">Atajos de Cobro Rápido</span>
                  <div class="flex flex-wrap gap-1.5">
                    <button *ngFor="let preset of getAbonoPresets(selectedLoanForAbono)"
                            type="button"
                            (click)="applyPreset(preset)"
                            [class]="'text-[11px] px-2.5 py-1.5 rounded-lg font-mono font-bold border transition-all duration-150 flex items-center gap-1.5 ' + 
                                     (abonoMonto === preset.amount && (!preset.tipoPago || abonoTipoPago === preset.tipoPago)
                                        ? 'bg-caterpillar text-industrial-black border-caterpillar shadow-md font-black' 
                                        : (preset.highlight 
                                            ? 'bg-amber-950/50 border-amber-500/60 text-amber-400 hover:border-caterpillar hover:text-caterpillar' 
                                            : 'bg-industrial-surface border-industrial-border text-industrial-muted hover:border-caterpillar/50 hover:text-caterpillar'))">
                      <span>{{ preset.label }}</span>
                      <span [class]="(abonoMonto === preset.amount && (!preset.tipoPago || abonoTipoPago === preset.tipoPago)) ? 'text-industrial-black font-black' : 'text-semantic-emerald font-black'">
                        ({{ loanService.settings()?.monedaSimbolo || '₡' }}{{ preset.amount | number:'1.0-0' }})
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              <!-- Tipo de Abono manual (ALQUILER sin chips / fallback) -->
              <div *ngIf="selectedLoanForAbono.modalidad === 'ALQUILER' && getAbonoPresets(selectedLoanForAbono).length === 0">
                <label class="block text-xs text-industrial-muted uppercase font-mono mb-1">Concepto de Abono</label>
                <div class="grid grid-cols-2 gap-2">
                  <button type="button" (click)="abonoTipoPago = 'CUOTA_RENTA'" 
                          [class]="'py-2 text-xs font-bold rounded-lg border transition-all ' + (abonoTipoPago === 'CUOTA_RENTA' ? 'bg-caterpillar text-industrial-black border-caterpillar' : 'bg-industrial-surface text-industrial-muted border-industrial-border hover:border-caterpillar/50')">🔄 Pago de Renta</button>
                  <button type="button" (click)="abonoTipoPago = 'ABONO_CAPITAL'" 
                          [class]="'py-2 text-xs font-bold rounded-lg border transition-all ' + (abonoTipoPago === 'ABONO_CAPITAL' ? 'bg-caterpillar text-industrial-black border-caterpillar' : 'bg-industrial-surface text-industrial-muted border-industrial-border hover:border-caterpillar/50')">💰 Retorno Capital</button>
                </div>
              </div>
              <!-- Método de Pago -->
              <div>
                <label class="block text-xs text-industrial-muted uppercase font-mono mb-1">Método de Pago</label>
                <div class="grid grid-cols-3 gap-2">
                  <button type="button" (click)="abonoMetodoPago = PaymentMethod.EFECTIVO" 
                          [class]="'py-2 text-xs font-bold rounded-lg border transition-all ' + (abonoMetodoPago === PaymentMethod.EFECTIVO ? 'bg-caterpillar text-industrial-black border-caterpillar' : 'bg-industrial-surface text-industrial-muted border-industrial-border hover:border-caterpillar/50')">💵 Efectivo</button>
                  <button type="button" (click)="abonoMetodoPago = PaymentMethod.SINPE" 
                          [class]="'py-2 text-xs font-bold rounded-lg border transition-all ' + (abonoMetodoPago === PaymentMethod.SINPE ? 'bg-caterpillar text-industrial-black border-caterpillar' : 'bg-industrial-surface text-industrial-muted border-industrial-border hover:border-caterpillar/50')">📲 SINPE</button>
                  <button type="button" (click)="abonoMetodoPago = PaymentMethod.TRANSFERENCIA" 
                          [class]="'py-2 text-xs font-bold rounded-lg border transition-all ' + (abonoMetodoPago === PaymentMethod.TRANSFERENCIA ? 'bg-caterpillar text-industrial-black border-caterpillar' : 'bg-industrial-surface text-industrial-muted border-industrial-border hover:border-caterpillar/50')">🏦 Transfer.</button>
                </div>
              </div>
              <!-- Referencia y Comprobante (SINPE / Transferencia) -->
              <div *ngIf="abonoMetodoPago !== PaymentMethod.EFECTIVO" class="bg-industrial-surface/50 border border-industrial-border rounded-xl p-3 space-y-2.5">
                <div>
                  <label class="block text-[10px] text-caterpillar uppercase font-mono mb-1">Nº Referencia / Comprobante (Opcional)</label>
                  <input type="text" [(ngModel)]="abonoReferencia" name="abonoReferencia" placeholder="Ej: 98451234"
                         class="w-full bg-industrial-dark border border-industrial-border rounded-lg p-2.5 text-white text-xs font-mono focus:outline-none focus:border-caterpillar">
                </div>
                <div>
                  <label class="block text-[10px] text-industrial-muted uppercase font-mono mb-1.5">Foto del Comprobante (Opcional)</label>
                  <div *ngIf="!abonoComprobanteUrl" class="grid grid-cols-2 gap-2">
                    <label class="cursor-pointer bg-industrial-dark hover:border-caterpillar border border-industrial-border rounded-lg py-2 px-3 text-[11px] font-bold text-white flex items-center justify-center gap-1.5 transition">
                      <span>📷 Cámara</span>
                      <input type="file" accept="image/*" capture="environment" (change)="onComprobanteSelected($event)" [disabled]="uploadingComprobante()" class="hidden">
                    </label>
                    <label class="cursor-pointer bg-industrial-dark hover:border-caterpillar border border-industrial-border rounded-lg py-2 px-3 text-[11px] font-bold text-white flex items-center justify-center gap-1.5 transition">
                      <span>🖼️ Galería</span>
                      <input type="file" accept="image/*" (change)="onComprobanteSelected($event)" [disabled]="uploadingComprobante()" class="hidden">
                    </label>
                  </div>
                  <div *ngIf="uploadingComprobante()" class="text-[11px] text-caterpillar font-mono mt-1.5 animate-pulse">
                    Subiendo comprobante...
                  </div>
                  <div *ngIf="abonoComprobanteUrl" class="flex items-center justify-between bg-industrial-dark border border-emerald-500/40 rounded-lg p-2 gap-2">
                    <div class="flex items-center gap-2 min-w-0">
                      <img [src]="abonoComprobanteUrl" alt="Comprobante" class="w-10 h-10 object-cover rounded border border-industrial-border shrink-0">
                      <span class="text-[11px] text-emerald-400 font-bold truncate">Comprobante adjunto</span>
                    </div>
                    <button type="button" (click)="abonoComprobanteUrl = ''" class="text-[10px] text-semantic-red bg-semantic-red/10 border border-semantic-red/30 hover:bg-semantic-red/20 rounded-md font-bold shrink-0 px-2 py-0.5 transition">Quitar</button>
                  </div>
                </div>
              </div>
              <div>
                <label class="block text-xs text-industrial-muted uppercase font-mono mb-1">Notas / Observaciones</label>
                <input type="text" [(ngModel)]="abonoNotas" name="abonoNotas" placeholder="Opcional..." 
                       class="w-full bg-industrial-surface border border-industrial-border rounded-lg p-3 text-white text-sm focus:outline-none focus:border-caterpillar">
              </div>
              
              <button type="submit" [disabled]="uploadingComprobante()"
                      class="w-full bg-caterpillar hover:bg-caterpillar-dark text-industrial-black py-3 rounded-lg font-black uppercase tracking-wider text-sm transition duration-150 mt-4 shadow-lg disabled:opacity-50">
                {{ uploadingComprobante() ? 'Subiendo comprobante...' : 'Registrar Abono' }}
              </button>
            </form>
          </div>
        </div>
      </div>

      <!-- MODAL 3: Account Statement / Receipt Visual Pro -->
      <div *ngIf="showStatementModal()" class="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4 backdrop-blur-sm overscroll-contain">
        <div class="w-full max-w-sm flex flex-col items-center max-h-[92vh] overflow-y-auto overscroll-contain pr-0.5">
          
          <!-- Toggle Selectors (Outside of the screenshot wrapper to keep it clean) -->
          <div *ngIf="lastPayment()" class="flex bg-industrial-surface p-1 rounded-xl border border-industrial-border mb-4 w-full">
            <button (click)="showAsReceipt.set(true)" 
                    [class.bg-industrial-dark]="showAsReceipt()" 
                    [class.text-caterpillar]="showAsReceipt()" 
                    class="flex-1 text-[10px] font-black uppercase py-2.5 rounded-lg transition text-industrial-muted">
              Recibo de Abono
            </button>
            <button (click)="showAsReceipt.set(false)" 
                    [class.bg-industrial-dark]="!showAsReceipt()" 
                    [class.text-caterpillar]="!showAsReceipt()" 
                    class="flex-1 text-[10px] font-black uppercase py-2.5 rounded-lg transition text-industrial-muted">
              Estado de Cuenta
            </button>
          </div>

          <!-- Shared Account Statement / Receipt Card Wrapper -->
          <div *ngIf="selectedStatementLoan; let loan" id="statement-card" class="w-full bg-industrial-dark border border-industrial-border rounded-2xl p-6 shadow-2xl relative overflow-hidden text-industrial-light">
            <!-- Caterpillar Caution Stripe Accent -->
            <div class="absolute top-0 left-0 right-0 h-2 bg-gradient-to-r from-caterpillar via-industrial-black to-caterpillar bg-[length:30px_8px]"></div>

            <!-- VIEW 1: RECIBO DE ABONO -->
            <div *ngIf="showAsReceipt() && lastPayment()" class="space-y-4">
              <div class="text-center border-b border-industrial-border/60 pb-4 mt-2 mb-4 flex flex-col items-center">
                <img src="/assets/images/logo-header.webp" width="160" height="32" class="h-8 w-auto object-contain mb-2" alt="Logo Cat-Loan">
                <h2 class="text-xs text-caterpillar uppercase tracking-widest font-mono">Recibo de Abono Oficial</h2>
                <p class="text-[9px] text-industrial-muted uppercase tracking-wider font-mono">
                  {{ loanService.settings()?.nombreNegocio || 'CAT-LOAN Credit' }}
                </p>
              </div>


              <!-- Receipt Number and Date -->
              <div class="flex justify-between text-[9px] text-industrial-muted font-mono mb-4">
                <span>Nº Recibo: {{ lastPayment()?.numeroRecibo }}</span>
                <span>{{ lastPayment()?.fechaPago | date:'dd/MM/yyyy HH:mm' }}</span>
              </div>

              <!-- Details Grid -->
              <div class="space-y-2 text-xs border-b border-industrial-border/60 pb-4 mb-4">
                <div class="flex justify-between">
                  <span class="text-industrial-muted">Cliente:</span>
                  <span class="text-white font-extrabold">{{ loan.clienteNombre }}</span>
                </div>
                <div class="flex justify-between">
                  <span class="text-industrial-muted">Método de Pago:</span>
                  <span class="text-white font-bold">{{ lastPayment()?.metodoPago }}</span>
                </div>
                <div *ngIf="lastPayment()?.referenciaPago" class="flex justify-between">
                  <span class="text-industrial-muted">Referencia:</span>
                  <span class="text-caterpillar font-mono font-bold">{{ lastPayment()?.referenciaPago }}</span>
                </div>
                <div *ngIf="lastPayment()?.comprobanteUrl" class="flex justify-between items-center">
                  <span class="text-industrial-muted">Comprobante:</span>
                  <button type="button" (click)="previewComprobanteUrl.set(lastPayment()!.comprobanteUrl!)"
                          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 hover:border-emerald-400/60 text-[10px] font-bold uppercase tracking-wide whitespace-nowrap transition">
                    <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
                    Ver foto
                  </button>
                </div>
                <div *ngIf="lastPayment()?.notas" class="flex justify-between">
                  <span class="text-industrial-muted">Notas:</span>
                  <span class="text-white italic text-[11px]">{{ lastPayment()?.notas }}</span>
                </div>
              </div>

              <!-- Payment highlight -->
              <div class="bg-industrial-surface border border-industrial-border p-4 rounded-xl text-center mb-4">
                <ng-container *ngIf="lastReceiptMoraAmount() > 0; else singleAmount">
                  <span class="text-[10px] text-industrial-muted uppercase font-mono block mb-2">Desglose del Pago</span>
                  <div class="space-y-1.5 text-left mb-3">
                    <div class="flex justify-between text-xs">
                      <span class="text-industrial-muted">Cuotas abonadas:</span>
                      <span class="text-white font-bold">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ lastPayment()?.montoAbonado | number:'1.0-0' }}</span>
                    </div>
                    <div class="flex justify-between text-xs">
                      <span class="text-semantic-emerald font-bold">Pago de mora:</span>
                      <span class="text-semantic-emerald font-bold">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ lastReceiptMoraAmount() | number:'1.0-0' }}</span>
                    </div>
                    <div class="flex justify-between text-xs pt-1.5 border-t border-industrial-border/60">
                      <span class="text-industrial-muted font-bold uppercase">Total operación:</span>
                      <span class="text-caterpillar font-black text-sm">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ ((lastPayment()?.montoAbonado || 0) + lastReceiptMoraAmount()) | number:'1.0-0' }}</span>
                    </div>
                  </div>
                </ng-container>
                <ng-template #singleAmount>
                  <span class="text-[10px] text-industrial-muted uppercase font-mono block mb-1">Monto Abonado</span>
                  <span class="text-2xl text-caterpillar font-black">
                    {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ lastPayment()?.montoAbonado | number:'1.0-0' }}
                  </span>
                </ng-template>
              </div>

              <!-- Remaining Balance -->
              <div class="flex justify-between items-center text-xs font-mono uppercase tracking-wider mb-2">
                <span class="text-industrial-muted">Balance Restante:</span>
                <span class="text-white font-extrabold text-sm">
                  {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ loan.balancePendiente | number:'1.0-0' }}
                </span>
              </div>

              <div class="text-center pt-2 text-[10px] text-industrial-muted italic">
                ¡Gracias por su abono!
              </div>
            </div>

            <!-- VIEW 2: ESTADO DE CUENTA COMPLETO -->
            <div *ngIf="!showAsReceipt() || !lastPayment()" class="space-y-4">
              <div class="text-center border-b border-industrial-border/60 pb-4 mt-2 mb-4 flex flex-col items-center">
                <img src="/assets/images/logo-header.webp" width="160" height="32" class="h-8 w-auto object-contain mb-2" alt="Logo Cat-Loan">
                <h2 class="text-xs text-caterpillar uppercase tracking-widest font-mono">Estado de Cuenta Oficial</h2>
                <p class="text-[9px] text-industrial-muted uppercase tracking-wider font-mono">
                  {{ loanService.settings()?.nombreNegocio || 'CAT-LOAN Credit' }}
                </p>
              </div>


              <!-- Client Metadata -->
              <div class="space-y-1 text-sm mb-4">
                <div class="flex justify-between">
                  <span class="text-industrial-muted">Cliente:</span>
                  <span class="text-white font-extrabold">{{ loan.clienteNombre }}</span>
                </div>
                <div class="flex justify-between">
                  <span class="text-industrial-muted">Teléfono:</span>
                  <span class="text-white font-mono">{{ loan.clienteTelefono }}</span>
                </div>
                <div class="flex justify-between">
                  <span class="text-industrial-muted">F. Inicio:</span>
                  <span class="text-white font-mono">{{ loan.fechaInicio | date:'dd/MM/yyyy' }}</span>
                </div>
              </div>

              <!-- Financial Status Box -->
              <div class="bg-industrial-surface border border-industrial-border p-4 rounded-xl space-y-2 mb-4">
                <div class="flex justify-between text-xs">
                  <span class="text-industrial-muted">Monto Original:</span>
                  <span class="text-white font-bold">
                    {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ loan.totalAPagar | number:'1.0-0' }}
                  </span>
                </div>
                <div *ngIf="loan.multasAcumuladas" class="flex justify-between text-xs">
                  <span class="text-semantic-red font-bold">Multas por Mora:</span>
                  <span class="text-semantic-red font-bold">
                    +{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ loan.multasAcumuladas | number:'1.0-0' }}
                  </span>
                </div>
                <div *ngIf="loan.montoCondonado && loan.montoCondonado > 0" class="flex justify-between items-center text-xs">
                  <span class="text-amber-400 font-bold flex items-center gap-1">
                    🎁 Mora Condonada:
                  </span>
                  <div class="flex items-center gap-2">
                    <span class="text-amber-400 font-bold">
                      -{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ loan.montoCondonado | number:'1.0-0' }}
                    </span>
                    <button *ngIf="loanService.currentUser()?.rol !== Role.COBRADOR"
                            (click)="confirmReversarCondonacion(loan)"
                            title="Reversar condonación"
                            class="text-[9px] bg-amber-950/60 border border-amber-500/40 text-amber-400 hover:bg-amber-500 hover:text-industrial-black px-1.5 py-0.5 rounded transition font-bold">
                      Reversar
                    </button>
                  </div>
                </div>
                <div class="flex justify-between text-xs">
                  <span class="text-industrial-muted">Total Abonado:</span>
                  <span class="text-semantic-emerald font-bold">
                    -{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ (loan.totalAPagar || 0) + (loan.multasAcumuladas || 0) - (loan.balancePendiente || 0) | number:'1.0-0' }}
                  </span>
                </div>
                <div class="flex justify-between text-sm pt-2 border-t border-industrial-border/60 font-black">
                  <span class="text-white">BALANCE RESTANTE:</span>
                  <span class="text-caterpillar">
                    {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ loan.balancePendiente | number:'1.0-0' }}
                  </span>
                </div>
              </div>

              <!-- Payment Progress -->
              <div class="space-y-1.5 text-xs mb-4">
                <div class="flex justify-between">
                  <span class="text-industrial-muted">Progreso Cuotas:</span>
                  <span class="text-white font-bold">Cuota {{ loan.cuotaActual }} de {{ loan.cuotasTotales }}</span>
                </div>
                <div class="w-full bg-industrial-surface h-2.5 rounded-full overflow-hidden border border-industrial-border">
                  <div class="bg-caterpillar h-full rounded-full transition-all duration-300"
                       [style.width.%]="getProgressPercentage()"></div>
                </div>
              </div>

              <!-- Receipt Lists -->
              <div>
                <span class="text-xs text-industrial-muted uppercase font-mono block mb-2">Historial de Movimientos y Abonos</span>
                <div class="max-h-36 overflow-y-auto space-y-2 pr-1 border border-industrial-border/40 p-2 rounded-lg bg-industrial-surface/50">
                  <div *ngIf="loan.payments.length === 0" class="text-[10px] text-industrial-muted text-center py-4">
                    No se han registrado abonos aún
                  </div>
                  <div *ngFor="let pay of getVisibleStatementPayments(loan.payments)" 
                       [class]="'text-xs flex justify-between gap-2 p-2 border rounded-lg ' + (pay.tipoPago === PaymentTipo.CONDONACION_MORA ? 'bg-amber-950/30 border-amber-500/30' : pay.tipoPago === PaymentTipo.PAGO_MORA ? 'bg-rose-950/30 border-rose-500/30' : 'bg-industrial-dark border-industrial-border')">
                    <div class="min-w-0 flex-1">
                      <span class="text-[9px] text-industrial-muted font-mono block whitespace-nowrap">{{ pay.numeroRecibo }}</span>
                      <span class="text-[9px] text-white block">{{ pay.fechaPago | date:'dd/MM HH:mm' }}</span>
                      <div class="flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span *ngIf="pay.tipoPago === PaymentTipo.CONDONACION_MORA" 
                              class="text-[8px] font-bold uppercase rounded px-1 inline-block bg-amber-500/20 text-amber-300 border border-amber-500/30">
                          🎁 Condonación de Mora
                        </span>
                        <span *ngIf="pay.metodoPago && pay.tipoPago !== PaymentTipo.CONDONACION_MORA" 
                              [class]="'text-[8px] font-bold uppercase rounded px-1 inline-block ' + (pay.metodoPago === 'EFECTIVO' ? 'bg-amber-900/50 text-amber-400' : pay.metodoPago === 'SINPE' ? 'bg-blue-900/50 text-blue-400' : 'bg-purple-900/50 text-purple-400')">
                          {{ pay.metodoPago }}
                        </span>
                        <span *ngIf="pay.referenciaPago" class="text-[9px] text-caterpillar font-mono whitespace-nowrap">Ref: {{ pay.referenciaPago }}</span>
                        <button *ngIf="pay.comprobanteUrl" type="button" (click)="previewComprobanteUrl.set(pay.comprobanteUrl)"
                                class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 hover:border-emerald-400/60 text-[9px] font-bold uppercase tracking-wide whitespace-nowrap transition">
                          <svg class="w-2.5 h-2.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
                          Comprobante
                        </button>
                      </div>
                    </div>
                    <div class="flex flex-col items-end justify-between shrink-0">
                      <div class="flex items-center gap-1.5">
                        <span [class]="'whitespace-nowrap shrink-0 ' + (pay.tipoPago === PaymentTipo.CONDONACION_MORA ? 'text-amber-400 font-black' : pay.tipoPago === PaymentTipo.PAGO_MORA ? 'text-rose-400 font-black' : 'text-white font-black')">
                          {{ pay.tipoPago === PaymentTipo.CONDONACION_MORA || pay.tipoPago === PaymentTipo.PAGO_MORA ? '' : '' }}{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ pay.montoAbonado | number:'1.0-0' }}
                        </span>
                        <!-- Trash / Revert Icon (Visible only if current user is not COBRADOR) -->
                        <button *ngIf="loanService.currentUser()?.rol !== Role.COBRADOR" 
                                (click)="pay.tipoPago === PaymentTipo.CONDONACION_MORA ? confirmReversarCondonacion(loan, pay.id) : onDeletePayment(pay.id)"
                                class="text-semantic-red hover:text-red-400 p-0.5"
                                [title]="pay.tipoPago === PaymentTipo.CONDONACION_MORA ? 'Reversar Condonación' : 'Anular Abono'">
                          <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      </div>
                      <span class="text-[8px] text-industrial-muted block" *ngIf="pay.notas">{{ pay.notas }}</span>
                    </div>
                  </div>
                </div>
                <div *ngIf="(loan.payments?.length || 0) > 5" class="flex items-center justify-between pt-1 text-[10px] font-mono">
                  <span class="text-industrial-muted">{{ getVisibleStatementPayments(loan.payments).length }} / {{ loan.payments.length }}</span>
                  <div class="flex items-center gap-1.5">
                    <button *ngIf="statementVisibleLimit() < (loan.payments?.length || 0)" type="button" (click)="statementVisibleLimit.set(statementVisibleLimit() + 10)"
                            class="px-2 py-0.5 rounded bg-industrial-dark border border-industrial-border hover:border-caterpillar/50 text-caterpillar font-bold uppercase transition">
                      Ver más
                    </button>
                    <button *ngIf="statementVisibleLimit() > 5" type="button" (click)="statementVisibleLimit.set(5)"
                            class="px-2 py-0.5 rounded bg-industrial-dark border border-industrial-border hover:border-caterpillar/40 text-industrial-muted hover:text-white font-bold uppercase transition">
                      Menos
                    </button>
                  </div>
                </div>
              </div>
            </div>

          </div>

          <!-- Statement Modal Actions -->
          <div class="w-full flex gap-3 mt-4">
            <button (click)="showStatementModal.set(false)" 
                    class="flex-1 bg-industrial-surface border border-industrial-border hover:border-caterpillar/40 text-white hover:text-caterpillar text-xs font-bold py-3 rounded-lg transition duration-150 uppercase tracking-wider">
              Cerrar y volver
            </button>
            <button (click)="exportAndShare()" 
                    class="flex-1 bg-caterpillar hover:bg-caterpillar-dark text-industrial-black py-3 rounded-lg font-black uppercase text-xs tracking-wider flex items-center justify-center gap-2 transition duration-150 shadow-lg">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.684 10.742l4.63-2.315a1.5 1.5 0 11.536.536l-4.63 2.315a1.5 1.5 0 11-.536-.536zm0 2.516l4.63 2.315a1.5 1.5 0 11-.536.536l-4.63-2.315a1.5 1.5 0 11.536-.536z" />
              </svg>
              Compartir
            </button>
          </div>
        </div>
      </div>

      <!-- MODAL 4: Gestionar Cobradores -->
      <div *ngIf="showCobradoresModal()" class="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm overscroll-contain">
        <div class="bg-industrial-dark w-full max-w-md rounded-2xl border border-industrial-border p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto overscroll-contain">
          <div class="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-caterpillar via-industrial-black to-caterpillar bg-[length:30px_8px]"></div>
          
          <div class="flex justify-between items-center mb-4 mt-2">
            <h2 class="text-lg font-black text-white uppercase tracking-tight">Gestión de Equipo</h2>
            <button (click)="showCobradoresModal.set(false)" class="text-industrial-muted hover:text-caterpillar">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <!-- Existing Team -->
          <div class="mb-6 max-h-40 overflow-y-auto space-y-2">
            <h3 class="text-xs text-industrial-muted uppercase font-mono mb-2 border-b border-industrial-border/50 pb-1">Cobradores Actuales</h3>
            <div *ngIf="cobradores().length === 0" class="text-[10px] text-industrial-muted text-center py-2">
              Aún no tienes cobradores en tu equipo.
            </div>
            <div *ngFor="let cobrador of cobradores()" class="flex justify-between items-center bg-industrial-surface p-2.5 rounded-lg border border-industrial-border">
              <div>
                <span class="text-white font-bold text-sm block">{{ cobrador.nombre }}</span>
                <span class="text-caterpillar text-[10px] font-mono block">&#64;{{ cobrador.username }}</span>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-[9px] text-industrial-muted font-mono">{{ cobrador.telefono }}</span>
                
                <!-- Impersonate button (Only shown if we are an admin currently impersonating a lender) -->
                <button *ngIf="isImpersonatingLender"
                        (click)="impersonateCobrador(cobrador)"
                        title="Impersonar Cobrador"
                        class="bg-caterpillar hover:bg-caterpillar-dark text-industrial-black text-[10px] font-black uppercase px-2.5 py-1.5 rounded transition">
                  🕵️ Impersonar
                </button>
              </div>
            </div>
          </div>

          <!-- Add New Member Form -->
          <form (submit)="onCreateCobrador($event)" class="space-y-3 bg-industrial-surface/30 p-3 rounded-xl border border-industrial-border border-dashed">
            <h3 class="text-xs text-caterpillar uppercase font-mono mb-2">Crear Nuevo Cobrador</h3>
            
            <input type="text" [(ngModel)]="newCobradorData.nombre" name="nombre" placeholder="Nombre completo" required 
                   class="w-full bg-industrial-surface border border-industrial-border rounded-lg p-2.5 text-white text-xs focus:border-caterpillar outline-none">
            
            <input type="text" [(ngModel)]="newCobradorData.username" (input)="newCobradorData.username = newCobradorData.username.toLowerCase()" name="username" placeholder="Nombre de usuario (login)" required 
                   class="w-full bg-industrial-surface border border-industrial-border rounded-lg p-2.5 text-white text-xs focus:border-caterpillar outline-none">
            
            <input type="text" [(ngModel)]="newCobradorData.password" name="password" placeholder="Contraseña de acceso" required 
                   class="w-full bg-industrial-surface border border-industrial-border rounded-lg p-2.5 text-white text-xs focus:border-caterpillar outline-none">
            
            <input type="text" [(ngModel)]="newCobradorData.telefono" name="telefono" placeholder="Teléfono (+506...)" required 
                   class="w-full bg-industrial-surface border border-industrial-border rounded-lg p-2.5 text-white text-xs focus:border-caterpillar outline-none">
            
            <button type="submit" [disabled]="loadingCobrador()"
                    class="w-full bg-caterpillar hover:bg-caterpillar-dark text-industrial-black py-2.5 rounded-lg font-black uppercase tracking-wider text-xs transition mt-2">
              {{ loadingCobrador() ? 'Guardando...' : '+ Agregar Cobrador' }}
            </button>
          </form>
        </div>
      </div>

      <!-- Condonar Mora Modal -->
      <div *ngIf="showCondonarModal()" class="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm overscroll-contain">
        <div class="bg-industrial-dark w-full max-w-sm rounded-2xl border border-industrial-border p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto overscroll-contain">
          <div class="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-caterpillar via-industrial-black to-caterpillar bg-[length:30px_8px]"></div>
          
          <div class="flex justify-between items-center mb-4 mt-2">
            <div>
              <h2 class="text-base font-black text-white uppercase tracking-tight">🎁 Condonación de Mora</h2>
              <span class="text-xs text-industrial-muted block font-mono">{{ selectedLoanForCondonar?.clienteNombre }}</span>
            </div>
            <button (click)="showCondonarModal.set(false)" class="text-industrial-muted hover:text-caterpillar">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div class="mb-4 bg-industrial-surface/50 p-3 rounded-xl border border-industrial-border text-xs space-y-1">
            <div class="flex justify-between text-industrial-muted">
              <span>Mora Acumulada:</span>
              <span class="text-semantic-red font-bold font-mono">
                {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ (selectedLoanForCondonar?.multasAcumuladas || 0) | number:'1.0-0' }}
              </span>
            </div>
          </div>

          <form (submit)="onCondonarSubmit($event)" class="space-y-4">
            <div>
              <div class="flex justify-between items-center mb-1">
                <label class="block text-xs text-industrial-muted uppercase font-mono">Monto a Condonar</label>
                <button type="button" (click)="condonarTodo()" class="text-[10px] text-caterpillar bg-caterpillar/10 border border-caterpillar/30 hover:bg-caterpillar/20 rounded-md px-2 py-0.5 font-bold transition">
                  Condonar Todo (₡{{ (selectedLoanForCondonar?.multasAcumuladas || 0) | number:'1.0-0' }})
                </button>
              </div>
              <input type="number" [(ngModel)]="condonarMonto" name="condonarMonto" required min="1" [max]="selectedLoanForCondonar?.multasAcumuladas || 0" placeholder="Ej: 5000"
                     class="w-full bg-industrial-surface border border-industrial-border rounded-lg p-3 text-white text-sm focus:border-caterpillar outline-none font-mono">
            </div>

            <div>
              <label class="block text-xs text-industrial-muted uppercase font-mono mb-1">Motivo (Opcional)</label>
              <input type="text" [(ngModel)]="condonarMotivo" name="condonarMotivo" placeholder="Ej: Cliente fiel, arreglo de pago"
                     class="w-full bg-industrial-surface border border-industrial-border rounded-lg p-3 text-white text-xs focus:border-caterpillar outline-none">
            </div>

            <button type="submit" [disabled]="loanService.loading()"
                    class="w-full bg-caterpillar hover:bg-caterpillar-dark text-industrial-black py-3 rounded-lg font-black uppercase tracking-wider text-xs transition duration-150 shadow-lg">
              {{ loanService.loading() ? 'Procesando...' : 'Confirmar Condonación' }}
            </button>
          </form>
        </div>
      </div>


      <!-- Confirmation Modal -->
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
            <button (click)="closeConfirmModal()" class="flex-1 bg-industrial-surface border border-industrial-border hover:border-caterpillar/40 text-white hover:text-caterpillar text-xs font-bold py-3 rounded-lg transition duration-150 uppercase tracking-wider">
              Cerrar y volver
            </button>
            <button (click)="executeConfirmAction()" [ngClass]="confirmModalConfig()?.danger ? 'bg-semantic-red hover:bg-red-600 text-white' : 'bg-caterpillar hover:bg-caterpillar-dark text-industrial-black'" class="flex-1 font-black uppercase text-xs tracking-wider py-3 rounded-lg transition duration-150">
              Confirmar
            </button>
          </div>
        </div>
      </div>

      <!-- MODAL 6A: Cartera y Riesgo (EN LA CALLE) -->
      <div *ngIf="activeKpiModal() === 'cartera'" (click)="activeKpiModal.set(null)" class="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm overscroll-contain">
        <div (click)="$event.stopPropagation()" class="bg-industrial-dark w-full max-w-lg rounded-2xl border border-industrial-border p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto overscroll-contain">
          <div class="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-caterpillar via-industrial-black to-caterpillar bg-[length:30px_8px]"></div>
          <div class="flex justify-between items-center mb-4 mt-1">
            <div>
              <h2 class="text-lg font-black text-white uppercase tracking-tight">Cartera en la Calle</h2>
              <p class="text-[10px] text-caterpillar font-mono uppercase">BALANCE DE ACTIVO Y NIVEL DE RIESGO</p>
            </div>
            <button (click)="activeKpiModal.set(null)" class="text-industrial-muted hover:text-caterpillar">
              <svg class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>

          <div *ngIf="loadingFinancial()" class="space-y-4 animate-pulse">
            <div class="bg-industrial-surface border border-industrial-border rounded-xl p-4 space-y-2.5">
              <div class="h-3 w-44 bg-industrial-dark rounded"></div>
              <div class="h-3.5 w-full bg-industrial-dark/80 rounded"></div>
              <div class="h-3.5 w-full bg-industrial-dark/80 rounded"></div>
              <div class="h-3.5 w-5/6 bg-industrial-dark/70 rounded"></div>
              <div class="h-4 w-full bg-industrial-dark rounded pt-1"></div>
            </div>
            <div class="bg-industrial-surface border border-industrial-border rounded-xl p-4 space-y-2.5">
              <div class="flex justify-between">
                <div class="h-3 w-28 bg-industrial-dark rounded"></div>
                <div class="h-3 w-16 bg-industrial-dark rounded"></div>
              </div>
              <div class="h-2.5 w-full bg-industrial-dark rounded-full"></div>
              <div class="h-3.5 w-full bg-industrial-dark/70 rounded"></div>
              <div class="h-3.5 w-full bg-industrial-dark/70 rounded"></div>
            </div>
          </div>

          <div *ngIf="!loadingFinancial() && financialSummary()" class="space-y-4">
            <div class="bg-industrial-surface border border-industrial-border rounded-xl p-4 space-y-2 text-xs font-mono">
              <p class="text-[10px] text-caterpillar uppercase font-bold mb-1">Composición del Saldo ({{ financialSummary().portfolio.activeLoansCount }} activos · {{ financialSummary().portfolio.paidLoansCount }} cancelados)</p>
              <div class="flex justify-between gap-2"><span class="text-industrial-muted">Capital Prestado Pendiente:</span><span class="text-white font-bold whitespace-nowrap shrink-0">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ financialSummary().portfolio.capitalPendiente | number:'1.0-0' }}</span></div>
              <div class="flex justify-between gap-2"><span class="text-industrial-muted">Ganancia por Cobrar:</span><span class="text-caterpillar font-bold whitespace-nowrap shrink-0">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ financialSummary().portfolio.interesPendiente | number:'1.0-0' }}</span></div>
              <div class="flex justify-between gap-2"><span class="text-industrial-muted">Moras Pendientes:</span><span class="text-semantic-red font-bold whitespace-nowrap shrink-0">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ financialSummary().portfolio.morasPendientes | number:'1.0-0' }}</span></div>
              <div class="flex justify-between gap-2 border-t border-industrial-border/60 pt-2"><span class="text-white font-bold">Total en la Calle:</span><span class="text-white font-black whitespace-nowrap shrink-0">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ financialSummary().portfolio.carteraTotalPendiente | number:'1.0-0' }}</span></div>
            </div>

            <div class="bg-industrial-surface border border-industrial-border rounded-xl p-4 space-y-2.5 text-xs font-mono">
              <div class="flex items-center justify-between">
                <span class="text-[10px] text-industrial-muted uppercase font-bold">Salud de Cartera</span>
                <span class="text-[11px] font-black" [class.text-semantic-red]="carteraSalud().riesgoPorcentaje > 20" [class.text-emerald-400]="carteraSalud().riesgoPorcentaje <= 20">
                  {{ carteraSalud().riesgoPorcentaje }}% en mora
                </span>
              </div>
              <div class="w-full h-2.5 bg-industrial-dark rounded-full overflow-hidden flex border border-industrial-border/60">
                <div class="bg-emerald-500 h-full transition-all" [style.width.%]="100 - carteraSalud().riesgoPorcentaje"></div>
                <div class="bg-semantic-red h-full transition-all" [style.width.%]="carteraSalud().riesgoPorcentaje"></div>
              </div>
              <div class="flex justify-between gap-2"><span class="text-emerald-400">Al Día / Vence Hoy ({{ hoyCount() + alDiaCount() }}):</span><span class="text-white font-bold whitespace-nowrap shrink-0">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ carteraSalud().alDiaBalance | number:'1.0-0' }}</span></div>
              <div class="flex justify-between gap-2"><span class="text-semantic-red">Atrasada en Riesgo ({{ atrasadosCount() }}):</span><span class="text-semantic-red font-bold whitespace-nowrap shrink-0">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ carteraSalud().atrasadoBalance | number:'1.0-0' }}</span></div>
            </div>
          </div>

          <div class="flex flex-wrap gap-2.5 mt-5">
            <button *ngIf="atrasadosCount() > 0" (click)="activeTab.set('atrasados'); activeKpiModal.set(null)"
                    class="flex-1 bg-semantic-red/15 border border-semantic-red/40 text-semantic-red hover:bg-semantic-red hover:text-white text-xs font-black py-3 px-3 rounded-lg transition uppercase tracking-wider">
              Ver Atrasados ({{ atrasadosCount() }})
            </button>
            <button (click)="exportPortfolioCsv()" class="flex-1 bg-industrial-surface border border-caterpillar/40 text-caterpillar hover:bg-caterpillar hover:text-industrial-black text-xs font-black py-3 px-3 rounded-lg transition uppercase tracking-wider">
              Exportar CSV
            </button>
            <button (click)="activeKpiModal.set(null)" class="flex-1 bg-industrial-surface border border-industrial-border text-white hover:border-caterpillar/40 text-xs font-bold py-3 px-3 rounded-lg transition uppercase tracking-wider">
              Cerrar
            </button>
          </div>
        </div>
      </div>

      <!-- MODAL 6B: Flujo de Caja y Recaudación (ESTA SEMANA) -->
      <div *ngIf="activeKpiModal() === 'flujo'" (click)="activeKpiModal.set(null)" class="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm overscroll-contain">
        <div (click)="$event.stopPropagation()" class="bg-industrial-dark w-full max-w-lg rounded-2xl border border-industrial-border p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto overscroll-contain">
          <div class="h-1.5 bg-caterpillar -mx-6 -mt-6 mb-4"></div>
          <div class="flex justify-between items-center mb-4">
            <div>
              <h2 class="text-lg font-black text-white uppercase tracking-tight">Flujo de Caja y Cobranza</h2>
              <p class="text-[10px] text-caterpillar font-mono uppercase">META SEMANAL VS RECAUDACIÓN REAL</p>
            </div>
            <button (click)="activeKpiModal.set(null)" class="text-industrial-muted hover:text-caterpillar">
              <svg class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>

          <div class="flex gap-2 mb-4">
            <button (click)="loadFinancialSummary('today')" [class]="financialRange() === 'today' ? 'bg-caterpillar text-industrial-black border-caterpillar' : 'bg-industrial-surface text-industrial-muted border-industrial-border hover:text-white'" class="flex-1 py-2 rounded-lg text-[11px] font-black uppercase border transition">Hoy</button>
            <button (click)="loadFinancialSummary('week')" [class]="financialRange() === 'week' ? 'bg-caterpillar text-industrial-black border-caterpillar' : 'bg-industrial-surface text-industrial-muted border-industrial-border hover:text-white'" class="flex-1 py-2 rounded-lg text-[11px] font-black uppercase border transition">7 Días</button>
            <button (click)="loadFinancialSummary('month')" [class]="financialRange() === 'month' ? 'bg-caterpillar text-industrial-black border-caterpillar' : 'bg-industrial-surface text-industrial-muted border-industrial-border hover:text-white'" class="flex-1 py-2 rounded-lg text-[11px] font-black uppercase border transition">Este Mes</button>
          </div>

          <div *ngIf="loadingFinancial()" class="space-y-4 animate-pulse">
            <div class="bg-industrial-surface border border-industrial-border rounded-xl p-4 space-y-2.5">
              <div class="h-3.5 w-full bg-industrial-dark rounded"></div>
              <div class="h-4 w-full bg-industrial-dark/90 rounded"></div>
              <div class="h-2 w-full bg-industrial-dark rounded-full"></div>
            </div>
            <div class="bg-industrial-surface border border-industrial-border rounded-xl p-4 space-y-3">
              <div class="h-3 w-40 bg-industrial-dark rounded"></div>
              <div class="grid grid-cols-3 gap-2">
                <div class="h-12 bg-industrial-dark rounded-lg"></div>
                <div class="h-12 bg-industrial-dark rounded-lg"></div>
                <div class="h-12 bg-industrial-dark rounded-lg"></div>
              </div>
              <div class="h-3 w-full bg-industrial-dark/70 rounded"></div>
            </div>
          </div>

          <div *ngIf="!loadingFinancial() && financialSummary()" class="space-y-4">
            <div class="bg-industrial-surface border border-industrial-border rounded-xl p-4 space-y-2.5 text-xs font-mono">
              <div class="flex justify-between gap-2"><span class="text-industrial-muted">Meta Cobro Semanal Estimada:</span><span class="text-caterpillar font-bold whitespace-nowrap shrink-0">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ porCobrarEstaSemana() | number:'1.0-0' }}</span></div>
              <div class="flex justify-between gap-2"><span class="text-industrial-muted">Recaudado ({{ financialSummary().collections.count }} pagos):</span><span class="text-emerald-400 font-black text-sm whitespace-nowrap shrink-0">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ financialSummary().collections.total | number:'1.0-0' }}</span></div>
              <div *ngIf="financialRange() === 'week' && porCobrarEstaSemana() > 0" class="space-y-1 pt-1">
                <div class="flex justify-between text-[10px] text-industrial-muted">
                  <span>Cumplimiento de Meta (7 Días)</span>
                  <span class="text-caterpillar font-bold">{{ getWeeklyCollectionPct() }}%</span>
                </div>
                <div class="w-full h-2 bg-industrial-dark rounded-full overflow-hidden border border-industrial-border/60">
                  <div class="bg-caterpillar h-full transition-all" [style.width.%]="getWeeklyCollectionPct()"></div>
                </div>
              </div>
            </div>

            <div class="bg-industrial-surface border border-industrial-border rounded-xl p-4 space-y-3">
              <p class="text-[10px] text-caterpillar uppercase font-mono font-bold">Desglose por Método y Concepto</p>
              <div class="grid grid-cols-3 gap-2 text-[11px] font-mono">
                <div class="bg-industrial-dark p-2 rounded-lg border border-industrial-border/60">
                  <span class="text-industrial-muted text-[9px] block">Efectivo</span>
                  <span class="text-white font-bold whitespace-nowrap">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ financialSummary().collections.byMethod.EFECTIVO | number:'1.0-0' }}</span>
                </div>
                <div class="bg-industrial-dark p-2 rounded-lg border border-industrial-border/60">
                  <span class="text-industrial-muted text-[9px] block">SINPE</span>
                  <span class="text-white font-bold whitespace-nowrap">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ financialSummary().collections.byMethod.SINPE | number:'1.0-0' }}</span>
                </div>
                <div class="bg-industrial-dark p-2 rounded-lg border border-industrial-border/60">
                  <span class="text-industrial-muted text-[9px] block">Transfer.</span>
                  <span class="text-white font-bold whitespace-nowrap">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ financialSummary().collections.byMethod.TRANSFERENCIA | number:'1.0-0' }}</span>
                </div>
              </div>
              <div class="grid grid-cols-3 gap-2 text-[10px] font-mono pt-1 border-t border-industrial-border/50">
                <div><span class="text-industrial-muted">Cuotas/Cap:</span> <span class="text-white font-bold whitespace-nowrap">{{ loanService.settings()?.monedaSimbolo || '₡' }}{{ financialSummary().collections.byType.ABONO_CAPITAL | number:'1.0-0' }}</span></div>
                <div><span class="text-industrial-muted">Rentas:</span> <span class="text-white font-bold whitespace-nowrap">{{ loanService.settings()?.monedaSimbolo || '₡' }}{{ financialSummary().collections.byType.CUOTA_RENTA | number:'1.0-0' }}</span></div>
                <div><span class="text-industrial-muted">Moras:</span> <span class="text-rose-400 font-bold whitespace-nowrap">{{ loanService.settings()?.monedaSimbolo || '₡' }}{{ financialSummary().collections.byType.PAGO_MORA | number:'1.0-0' }}</span></div>
              </div>
            </div>
          </div>

          <div class="flex gap-2.5 mt-5">
            <button (click)="activeKpiModal.set(null); openTeamManagement.emit()" class="flex-1 bg-emerald-600/20 border border-emerald-500/40 text-emerald-400 hover:bg-emerald-600 hover:text-white text-xs font-black py-3 rounded-lg transition uppercase tracking-wider">
              Liquidaciones
            </button>
            <button (click)="activeKpiModal.set(null)" class="flex-1 bg-industrial-surface border border-industrial-border text-white hover:border-caterpillar/40 text-xs font-bold py-3 rounded-lg transition uppercase tracking-wider">
              Cerrar
            </button>
          </div>
        </div>
      </div>

      <!-- MODAL 6C: Rentabilidad y Ganancias (RENDIMIENTO) -->
      <div *ngIf="activeKpiModal() === 'rendimiento'" (click)="activeKpiModal.set(null)" class="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm overscroll-contain">
        <div (click)="$event.stopPropagation()" class="bg-industrial-dark w-full max-w-lg rounded-2xl border border-industrial-border p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto overscroll-contain">
          <div class="h-1.5 bg-emerald-500 -mx-6 -mt-6 mb-4"></div>
          <div class="flex justify-between items-center mb-4">
            <div>
              <h2 class="text-lg font-black text-white uppercase tracking-tight">Rentabilidad del Negocio</h2>
              <p class="text-[10px] text-emerald-400 font-mono uppercase">GANANCIAS REALIZADAS, MORAS Y RETORNO (ROI)</p>
            </div>
            <button (click)="activeKpiModal.set(null)" class="text-industrial-muted hover:text-caterpillar">
              <svg class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>

          <div *ngIf="loadingFinancial()" class="space-y-4 animate-pulse">
            <div class="bg-industrial-surface border border-industrial-border rounded-xl p-4 space-y-2.5">
              <div class="h-3 w-36 bg-industrial-dark rounded"></div>
              <div class="h-3.5 w-full bg-industrial-dark/80 rounded"></div>
              <div class="h-3.5 w-full bg-industrial-dark/80 rounded"></div>
              <div class="h-4 w-full bg-industrial-dark rounded"></div>
            </div>
            <div class="bg-industrial-surface border border-industrial-border rounded-xl p-4 space-y-2.5">
              <div class="h-3 w-44 bg-industrial-dark rounded"></div>
              <div class="h-3.5 w-full bg-industrial-dark/80 rounded"></div>
              <div class="h-3.5 w-full bg-industrial-dark/80 rounded"></div>
              <div class="h-4 w-full bg-industrial-dark rounded"></div>
            </div>
          </div>

          <div *ngIf="!loadingFinancial() && financialSummary()" class="space-y-4">
            <div class="bg-industrial-surface border border-industrial-border rounded-xl p-4 space-y-2 text-xs font-mono">
              <p class="text-[10px] text-emerald-400 uppercase font-bold mb-1">Ganancias Realizadas (En Caja)</p>
              <div class="flex justify-between gap-2"><span class="text-industrial-muted">Ganancia / Rentas Cobradas:</span><span class="text-emerald-400 font-bold whitespace-nowrap shrink-0">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ financialSummary().portfolio.interesCobrado | number:'1.0-0' }}</span></div>
              <div class="flex justify-between gap-2"><span class="text-industrial-muted">Moras Cobradas:</span><span class="text-rose-400 font-bold whitespace-nowrap shrink-0">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ financialSummary().portfolio.morasCobradas | number:'1.0-0' }}</span></div>
              <div class="flex justify-between gap-2 border-t border-industrial-border pt-2"><span class="text-emerald-400 font-bold">Ganancia Total Cobrada:</span><span class="text-emerald-400 font-black text-sm whitespace-nowrap shrink-0">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ financialSummary().portfolio.gananciaTotalCobrada | number:'1.0-0' }}</span></div>
            </div>

            <div class="bg-industrial-surface border border-industrial-border rounded-xl p-4 space-y-2 text-xs font-mono">
              <p class="text-[10px] text-caterpillar uppercase font-bold mb-1">Proyección y Retorno sobre Capital</p>
              <div class="flex justify-between gap-2"><span class="text-industrial-muted">Capital Total Colocado:</span><span class="text-white font-bold whitespace-nowrap shrink-0">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ financialSummary().portfolio.capitalTotalColocado | number:'1.0-0' }}</span></div>
              <div class="flex justify-between gap-2"><span class="text-industrial-muted">Ganancia Pactada (sin moras):</span><span class="text-white font-bold whitespace-nowrap shrink-0">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ financialSummary().portfolio.interesProyectado | number:'1.0-0' }}</span></div>
              <div class="flex justify-between gap-2"><span class="text-industrial-muted">Ganancia por Cobrar (Activos):</span><span class="text-caterpillar font-bold whitespace-nowrap shrink-0">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ financialSummary().portfolio.interesPendiente | number:'1.0-0' }}</span></div>
              <div class="flex justify-between gap-2 border-t border-industrial-border/60 pt-2"><span class="text-white font-bold">ROI Realizado sobre Capital:</span><span class="text-emerald-400 font-black whitespace-nowrap shrink-0">{{ financialSummary().portfolio.roiPorcentaje }}%</span></div>
            </div>
          </div>

          <div class="mt-5">
            <button (click)="activeKpiModal.set(null)" class="w-full bg-industrial-surface border border-industrial-border text-white hover:border-caterpillar/40 text-xs font-bold py-3 rounded-lg transition uppercase tracking-wider">
              Cerrar
            </button>
          </div>
        </div>
      </div>

      <!-- MODAL 7: Mi Caja y Liquidaciones (COBRADOR) -->
      <div *ngIf="showMiCajaModal()" class="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm overscroll-contain">
        <div class="bg-industrial-dark w-full max-w-md rounded-2xl border border-industrial-border p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto overscroll-contain">
          <div class="h-1 bg-emerald-500 -mx-6 -mt-6 mb-4"></div>
          <div class="flex justify-between items-center mb-4">
            <div>
              <h2 class="text-lg font-black text-white uppercase tracking-tight">Mi Caja Pendiente</h2>
              <p class="text-[10px] text-emerald-400 font-mono uppercase">SALDOS POR ENTREGAR AL ADMINISTRADOR</p>
            </div>
            <button (click)="showMiCajaModal.set(false)" class="text-industrial-muted hover:text-caterpillar">
              <svg class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          </div>
          <div *ngIf="loadingMiCaja()" class="space-y-4 animate-pulse mb-4">
            <div class="bg-industrial-surface border border-industrial-border rounded-xl p-4 space-y-2.5">
              <div class="h-3.5 w-full bg-industrial-dark rounded"></div>
              <div class="h-3.5 w-full bg-industrial-dark rounded"></div>
              <div class="h-3.5 w-full bg-industrial-dark rounded"></div>
              <div class="h-4 w-full bg-industrial-dark/90 rounded"></div>
            </div>
            <div class="space-y-2">
              <div class="h-10 bg-industrial-surface border border-industrial-border rounded-lg"></div>
              <div class="h-10 bg-industrial-surface border border-industrial-border rounded-lg"></div>
            </div>
          </div>
          <ng-container *ngIf="!loadingMiCaja()">
            <div class="bg-industrial-surface border border-industrial-border rounded-xl p-4 space-y-2 text-xs font-mono mb-4">
              <div class="flex justify-between"><span class="text-industrial-muted">Efectivo:</span><span class="text-white font-bold">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ miCajaDetalle().saldoEfectivo | number:'1.0-0' }}</span></div>
              <div class="flex justify-between"><span class="text-industrial-muted">SINPE Móvil:</span><span class="text-white font-bold">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ miCajaDetalle().saldoSinpe | number:'1.0-0' }}</span></div>
              <div class="flex justify-between"><span class="text-industrial-muted">Transferencia:</span><span class="text-white font-bold">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ miCajaDetalle().saldoTransferencia | number:'1.0-0' }}</span></div>
              <div class="flex justify-between border-t border-industrial-border pt-2 text-sm"><span class="text-emerald-400 font-bold">TOTAL EN CAJA:</span><span class="text-emerald-400 font-black">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ miCajaTotal() | number:'1.0-0' }}</span></div>
            </div>
            <p class="text-[10px] text-industrial-muted uppercase font-mono mb-2">Últimas Liquidaciones <span class="text-industrial-muted/70">(toca para ver detalle)</span></p>
            <div class="space-y-2 max-h-60 overflow-y-auto mb-4">
              <div *ngIf="misLiquidaciones().length === 0" class="text-center py-4 text-xs text-industrial-muted border border-dashed border-industrial-border/60 rounded-lg">Sin liquidaciones previas.</div>
              <div *ngFor="let liq of misLiquidaciones()"
                   (click)="toggleLiquidacionDetail(liq.id)"
                   class="bg-industrial-surface border border-industrial-border hover:border-emerald-500/40 p-3 rounded-lg text-[11px] font-mono cursor-pointer transition space-y-2">
                <div class="flex justify-between items-center gap-2">
                  <div class="flex items-center gap-2 min-w-0">
                    <svg class="w-3.5 h-3.5 text-industrial-muted transition-transform shrink-0"
                         [class.rotate-90]="expandedLiquidacionId() === liq.id"
                         fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
                    </svg>
                    <span class="text-industrial-muted truncate">{{ liq.fecha | date:'dd/MM/yyyy HH:mm' }}</span>
                  </div>
                  <span class="text-emerald-400 font-bold whitespace-nowrap shrink-0">
                    {{ loanService.settings()?.monedaSimbolo || '₡' }} {{ liq.montoTotal | number:'1.0-0' }}
                  </span>
                </div>
                <div *ngIf="expandedLiquidacionId() === liq.id"
                     class="border-t border-industrial-border/70 pt-2 space-y-1 text-[10px]">
                  <div class="flex justify-between"><span class="text-industrial-muted">Efectivo:</span><span class="text-white whitespace-nowrap">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ liq.montoEfectivo | number:'1.0-0' }}</span></div>
                  <div class="flex justify-between"><span class="text-industrial-muted">SINPE Móvil:</span><span class="text-white whitespace-nowrap">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ liq.montoSinpe | number:'1.0-0' }}</span></div>
                  <div class="flex justify-between"><span class="text-industrial-muted">Transferencia:</span><span class="text-white whitespace-nowrap">{{ loanService.settings()?.monedaSimbolo || '₡' }} {{ liq.montoTransferencia | number:'1.0-0' }}</span></div>
                  <div class="flex justify-between pt-1">
                    <span class="text-industrial-muted">Estado:</span>
                    <span class="text-emerald-400 font-bold uppercase">{{ liq.estado === 'LIQUIDATED' ? 'Liquidada' : liq.estado }}</span>
                  </div>
                  <p *ngIf="liq.notas" class="text-industrial-muted italic pt-1 border-t border-industrial-border/40">
                    "{{ liq.notas }}"
                  </p>
                </div>
              </div>
            </div>
          </ng-container>
          <button (click)="showMiCajaModal.set(false)" class="w-full bg-industrial-surface border border-industrial-border text-white hover:border-caterpillar/40 text-xs font-bold py-3 rounded-lg transition uppercase">
            Cerrar y volver
          </button>
        </div>
      </div>

      <!-- MODAL 8: Vista previa de comprobante -->
      <div *ngIf="previewComprobanteUrl()" (click)="previewComprobanteUrl.set(null)"
           class="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4 backdrop-blur-sm">
        <div (click)="$event.stopPropagation()" class="bg-industrial-dark border border-industrial-border rounded-2xl p-4 max-w-md w-full space-y-3">
          <div class="flex items-center justify-between">
            <span class="text-xs font-black text-white uppercase tracking-wider">Comprobante de Pago</span>
            <button (click)="previewComprobanteUrl.set(null)" class="text-industrial-muted hover:text-caterpillar text-sm font-bold px-2">✕</button>
          </div>
          <img [src]="previewComprobanteUrl()" alt="Comprobante de pago" class="w-full max-h-[70vh] object-contain rounded-lg border border-industrial-border bg-black">
        </div>
      </div>

    </div>
  `,
  styles: [`
    /* Custom scrollbar styling inside statement scroll container */
    div::-webkit-scrollbar {
      width: 4px;
    }
  `]
})
export class DashboardComponent implements OnInit {
  Role = Role;
  PaymentMethod = PaymentMethod;
  FineFrequency = FineFrequency;
  LoanStatus = LoanStatus;
  LoanModalidad = LoanModalidad;
  LoanFrecuencia = LoanFrecuencia;
  PaymentTipo = PaymentTipo;
  loanService = inject(LoanService);
  private clientService = inject(ClientService);
  toastService = inject(ToastService);
  adminService = inject(AdminService);
  private shareService = inject(ShareService);

  @Output() openSettings = new EventEmitter<void>();
  @Output() openCreateLoan = new EventEmitter<Loan | void>();
  @Output() openEditLoan = new EventEmitter<Loan>();
  @Output() openTeamManagement = new EventEmitter<void>();
  @Output() openClientsDirectory = new EventEmitter<void>();
  @Output() openStatementEvent = new EventEmitter<Loan>();


  // States
  activeTab = signal<'atrasados' | 'hoy' | 'dia' | 'pagados'>('hoy');
  activeDayFilter = signal<string>('TODO');
  searchQuery = '';
  showEditModal = signal<boolean>(false);
  showAbonoModal = signal<boolean>(false);
  showStatementModal = signal<boolean>(false);
  showCobradoresModal = signal<boolean>(false);
  showCondonarModal = signal<boolean>(false);
  activeKpiModal = signal<'cartera' | 'flujo' | 'rendimiento' | null>(null);
  carteraSalud = signal<{ alDiaBalance: number; atrasadoBalance: number; riesgoPorcentaje: number }>({
    alDiaBalance: 0,
    atrasadoBalance: 0,
    riesgoPorcentaje: 0
  });
  loadingFinancial = signal<boolean>(false);
  financialRange = signal<'today' | 'week' | 'month'>('today');
  financialSummary = signal<any | null>(null);
  showMiCajaModal = signal<boolean>(false);
  loadingMiCaja = signal<boolean>(false);
  miCajaTotal = signal<number>(0);
  miCajaDetalle = signal<{ saldoEfectivo: number; saldoSinpe: number; saldoTransferencia: number }>({ saldoEfectivo: 0, saldoSinpe: 0, saldoTransferencia: 0 });
  misLiquidaciones = signal<any[]>([]);
  expandedLiquidacionId = signal<string | null>(null);
  statementVisibleLimit = signal<number>(5);

  getSortedPayments(payments: any[] | undefined): any[] {
    if (!payments?.length) return [];
    return [...payments].sort((a, b) => new Date(b.fechaPago).getTime() - new Date(a.fechaPago).getTime());
  }

  getVisibleStatementPayments(payments: any[] | undefined): any[] {
    return this.getSortedPayments(payments).slice(0, this.statementVisibleLimit());
  }
  selectedLoanForCondonar: Loan | null = null;
  condonarMonto: number | null = null;
  condonarMotivo: string = '';

  confirmModalConfig = signal<{ title: string; message: string; danger?: boolean; action: () => void } | null>(null);

  openCondonarModal(loan: Loan) {
    this.selectedLoanForCondonar = loan;
    this.condonarMonto = loan.multasAcumuladas || 0;
    this.condonarMotivo = 'Exoneración de mora otorgada por el prestamista';
    this.showCondonarModal.set(true);
  }

  condonarTodo() {
    if (this.selectedLoanForCondonar) {
      this.condonarMonto = this.selectedLoanForCondonar.multasAcumuladas || 0;
    }
  }

  async onCondonarSubmit(event: Event) {
    event.preventDefault();
    if (!this.selectedLoanForCondonar || !this.condonarMonto || this.condonarMonto <= 0) return;

    try {
      const res = await this.loanService.condonarMora(
        this.selectedLoanForCondonar.id,
        this.condonarMonto,
        this.condonarMotivo
      );
      this.toastService.show(res.message || 'Condonación procesada correctamente');
      this.showCondonarModal.set(false);
      this.recalculateCounts();
    } catch (err: any) {
      this.toastService.show(err.error?.error || 'Error al condonar la mora', 'error');
    }
  }

  confirmReversarCondonacion(loan: Loan, paymentId?: string) {
    this.confirmModalConfig.set({
      title: 'Reversar Condonación',
      message: `¿Está seguro de que desea anular/reversar la condonación otorgada a ${loan.clienteNombre}? La mora acumulada se recalculará automáticamente.`,
      danger: true,
      action: async () => {
        try {
          const res = await this.loanService.reversarCondonacion(loan.id, paymentId);
          this.toastService.success(res.message || 'Condonación reversada correctamente');
          const updated = this.loans().find(l => l.id === loan.id);
          if (updated && this.selectedStatementLoan?.id === loan.id) {
            this.selectedStatementLoan = updated;
          }
          this.recalculateCounts();
        } catch (err: any) {
          this.toastService.error(err.error?.error || 'Error al reversar la condonación');
        }
      }
    });
  }


  get isImpersonatingLender(): boolean {
    return !!this.loanService.getAdminBackupToken();
  }

  // Receipt and Account Statement toggles
  showAsReceipt = signal<boolean>(false);
  lastPayment = signal<Payment | null>(null);
  /** Mora amount handled via condonarMora in the last Poner al Día operation, for receipt display */
  lastReceiptMoraAmount = signal<number>(0);

  cobradores = signal<any[]>([]);
  loadingCobrador = signal<boolean>(false);
  newCobradorData = { nombre: '', username: '', password: '', telefono: '+506 ' };

  // Selected entities
  selectedLoanForAbono: Loan | null = null;
  selectedStatementLoan: Loan | null = null;
  editLoanData = {
    id: '',
    clienteNombre: '',
    clienteTelefono: '',
    montoOriginal: null as number | null,
    cuotaSemanal: null as number | null,
    diaCobro: 1,
    porcentaje: null as number | null,
    creationMode: 'porcentaje' as 'porcentaje' | 'monto_fijo',
    totalAPagarDirect: null as number | null,
    fineAmount: null as number | null,
    fineFrequency: FineFrequency.DAILY as FineFrequency,
    graceDays: 0,
    hasFine: false,
    hasPayments: false
  };
  abonoMonto: number | null = null;
  abonoNotas: string = '';
  abonoReferencia: string = '';
  abonoComprobanteUrl: string = '';
  uploadingComprobante = signal<boolean>(false);
  previewComprobanteUrl = signal<string | null>(null);
  abonoMetodoPago: PaymentMethod = PaymentMethod.EFECTIVO;
  abonoTipoPago: 'CUOTA_RENTA' | 'ABONO_CAPITAL' = 'CUOTA_RENTA';
  /** Mora portion of the active preset — used to split into condonarMora + addPayment */
  activePresetMoraAmount: number = 0;

  // Get current weekday mapped to 1-7 based on tenant's timezone
  get currentWeekday(): number {
    const tz = this.loanService.settings()?.timezone || 'America/Costa_Rica';
    return getWeekdayInTimezone(new Date(), tz);
  }

  // Count helper functions
  atrasadosCount = signal<number>(0);
  hoyCount = signal<number>(0);
  alDiaCount = signal<number>(0);
  pagadosCount = signal<number>(0);

  // Read signals
  loans = this.loanService.loans;
  capitalEnCalle = this.loanService.capitalEnCalle;
  porCobrarEstaSemana = this.loanService.porCobrarEstaSemana;
  rendimientoEstimado = this.loanService.rendimientoEstimado;

  ngOnInit() {
    this.loanService.loadLoans().then(() => {
      this.recalculateCounts();
    });
  }

  recalculateCounts() {
    const list = this.loans();
    const tz = this.loanService.settings()?.timezone || 'America/Costa_Rica';
    const diasMinimos = this.loanService.settings()?.diasMinimosPrimerCobro ?? 3;

    let atrasados = 0;
    let hoy = 0;
    let aldia = 0;
    let pagados = 0;
    let alDiaBalance = 0;
    let atrasadoBalance = 0;

    list.forEach(l => {
      if (l.estado === LoanStatus.PAID) {
        pagados++;
        return;
      }

      const bal = Number(l.balancePendiente || 0);
      const status = getLoanPortfolioStatus(l, tz, diasMinimos);
      if (status === 'ATRASADO') {
        atrasados++;
        atrasadoBalance += bal;
      } else if (status === 'HOY') {
        hoy++;
        alDiaBalance += bal;
      } else {
        aldia++;
        alDiaBalance += bal;
      }
    });

    const totalActivoBal = alDiaBalance + atrasadoBalance;
    const riesgoPorcentaje = totalActivoBal > 0 ? Math.round((atrasadoBalance / totalActivoBal) * 100) : 0;

    this.atrasadosCount.set(atrasados);
    this.hoyCount.set(hoy);
    this.alDiaCount.set(aldia);
    this.pagadosCount.set(pagados);
    this.carteraSalud.set({ alDiaBalance, atrasadoBalance, riesgoPorcentaje });

    if (this.loanService.currentUser()?.rol === Role.COBRADOR) {
      void this.loadMiCaja();
    }
  }

  async loadMiCaja() {
    const uid = this.loanService.currentUser()?.id;
    if (!uid) return;
    try {
      const res = await this.loanService.getCajaCobrador(uid);
      this.miCajaDetalle.set({
        saldoEfectivo: Number(res.caja?.saldoEfectivo || 0),
        saldoSinpe: Number(res.caja?.saldoSinpe || 0),
        saldoTransferencia: Number(res.caja?.saldoTransferencia || 0)
      });
      this.miCajaTotal.set(Number(res.total || 0));
    } catch (_) {}
  }

  toggleLiquidacionDetail(id: string) {
    this.expandedLiquidacionId.set(this.expandedLiquidacionId() === id ? null : id);
  }

  async openMiCajaModal() {
    this.expandedLiquidacionId.set(null);
    this.showMiCajaModal.set(true);
    this.loadingMiCaja.set(true);
    try {
      await this.loadMiCaja();
      const list = await this.loanService.getLiquidaciones();
      this.misLiquidaciones.set(list || []);
    } catch (_) {
    } finally {
      this.loadingMiCaja.set(false);
    }
  }

  async openKpiModal(modal: 'cartera' | 'flujo' | 'rendimiento') {
    this.activeKpiModal.set(modal);
    const defaultRange = modal === 'flujo' ? 'week' : this.financialRange();
    await this.loadFinancialSummary(defaultRange);
  }

  getWeeklyCollectionPct(): number {
    const meta = this.porCobrarEstaSemana();
    const rec = Number(this.financialSummary()?.collections?.total || 0);
    if (meta <= 0) return 0;
    return Math.min(100, Math.round((rec / meta) * 100));
  }

  async loadFinancialSummary(range: 'today' | 'week' | 'month') {
    this.financialRange.set(range);
    this.loadingFinancial.set(true);
    const tz = this.loanService.settings()?.timezone || 'America/Costa_Rica';
    const now = new Date();
    const to = getDateStringInTimezone(now, tz);
    let from = to;
    if (range === 'week') {
      const d = new Date(now);
      d.setDate(d.getDate() - 6);
      from = getDateStringInTimezone(d, tz);
    } else if (range === 'month') {
      from = `${to.slice(0, 7)}-01`;
    }
    try {
      const summary = await this.loanService.getFinancialSummary(from, to);
      this.financialSummary.set(summary);
    } catch {
      this.toastService.error('Error al cargar el resumen financiero');
    } finally {
      this.loadingFinancial.set(false);
    }
  }

  exportPortfolioCsv() {
    const rows = this.loans();
    const headers = ['Cliente', 'Telefono', 'Cedula', 'Modalidad', 'Frecuencia', 'Estado', 'MontoOriginal', 'TotalAPagar', 'Cuota', 'Multas', 'BalancePendiente'];
    const escape = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      headers.join(','),
      ...rows.map(l => [
        escape(l.client?.nombre || ''),
        escape(l.client?.telefono || ''),
        escape(l.client?.numeroIdentificacion || ''),
        escape(l.modalidad || 'TRADICIONAL'),
        escape(l.frecuenciaPago || 'SEMANAL'),
        escape(l.estado === LoanStatus.PAID ? 'CANCELADO' : l.estado === LoanStatus.ACTIVE ? 'ACTIVO' : l.estado),
        Number(l.montoOriginal || 0),
        Number(l.totalAPagar || 0),
        Number(l.cuotaSemanal || 0),
        Number(l.multasAcumuladas || 0),
        Number(l.balancePendiente || 0)
      ].join(','))
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cartera_catloan_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    this.toastService.success('Cartera exportada en CSV');
  }

  getLoansCountForDay(dayKey: string): number {
    const list = this.loans();
    if (dayKey === 'TODO') return list.filter(l => l.estado !== LoanStatus.PAID).length;
    const dayNum = Number(dayKey);
    return list.filter(l => l.estado !== LoanStatus.PAID && l.diaCobro === dayNum).length;
  }

  getNextPaymentDate(loan: any): string {
    const tz = this.loanService.settings()?.timezone || 'America/Costa_Rica';
    const diasMinimos = this.loanService.settings()?.diasMinimosPrimerCobro ?? 3;
    return formatNextPaymentDate(loan, tz, diasMinimos);
  }

  filteredLoans(): Loan[] {
    const list = this.loans();
    const dayF = this.activeDayFilter();
    const q = this.searchQuery.trim().toLowerCase();

    return list.filter(l => {
      if (q) {
        const name = (l.client?.nombre || '').toLowerCase();
        const phone = (l.client?.telefono || '').toLowerCase();
        const doc = (l.client?.numeroIdentificacion || '').toLowerCase();
        if (!name.includes(q) && !phone.includes(q) && !doc.includes(q)) return false;
      }

      if (this.activeTab() === 'pagados') {
        return l.estado === LoanStatus.PAID;
      }

      if (l.estado === LoanStatus.PAID) return false;

      // Filter by day of week if specified (and tab is not 'hoy')
      if (this.activeTab() !== 'hoy' && dayF !== 'TODO' && l.diaCobro !== Number(dayF)) {
        return false;
      }

      const tz = this.loanService.settings()?.timezone || 'America/Costa_Rica';
      const diasMinimos = this.loanService.settings()?.diasMinimosPrimerCobro ?? 3;
      const status = getLoanPortfolioStatus(l, tz, diasMinimos);

      if (this.activeTab() === 'atrasados') {
        return status === 'ATRASADO';
      }
      if (this.activeTab() === 'hoy') {
        return status === 'HOY';
      }
      return status === 'AL_DIA';
    });
  }

  onWheelScroll(event: WheelEvent) {
    if (event.deltaY !== 0) {
      const container = event.currentTarget as HTMLElement;
      const isAtLeft = container.scrollLeft <= 0 && event.deltaY < 0;
      const isAtRight = container.scrollLeft + container.clientWidth >= container.scrollWidth - 1 && event.deltaY > 0;
      if (!isAtLeft && !isAtRight) {
        event.preventDefault();
        container.scrollBy({ left: event.deltaY > 0 ? 120 : -120, behavior: 'smooth' });
      }
    }
  }


  getProgressPercentage(): number {
    if (!this.selectedStatementLoan) return 0;
    const isAlquiler = this.selectedStatementLoan.modalidad === 'ALQUILER';
    if (isAlquiler) {
      const totalAbonadoCapital = this.selectedStatementLoan.payments
        .filter(p => p.tipoPago === 'ABONO_CAPITAL')
        .reduce((sum, p) => sum + Number(p.montoAbonado), 0);
      return Math.min(100, Math.round((totalAbonadoCapital / Number(this.selectedStatementLoan.montoOriginal)) * 100));
    }
    const paid = Number(this.selectedStatementLoan.totalAPagar) - Number(this.selectedStatementLoan.balancePendiente);
    return Math.min(100, Math.round((paid / Number(this.selectedStatementLoan.totalAPagar)) * 100));
  }

  getPrefixByCurrency(monedaCodigo: string | undefined): string {
    if (!monedaCodigo) return '+506';
    const mapping: Record<string, string> = {
      'CRC': '+506',
      'MXN': '+52',
      'COP': '+57',
      'CLP': '+56',
      'PEN': '+51',
      'GTQ': '+502',
      'HNL': '+504',
      'NIO': '+505',
      'PAB': '+507',
      'USD': '+1',
      'DOP': '+1',
      'EUR': '+34',
      'VES': '+58',
      'ARS': '+54',
      'BOB': '+591',
      'PYG': '+595',
      'UYU': '+598',
      'BRL': '+55'
    };
    return mapping[monedaCodigo.toUpperCase()] || '+506';
  }

  sendWhatsappReminder(loan: Loan) {
    const settings = this.loanService.settings();
    const moneda = settings?.monedaSimbolo || '₡';
    const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
    const saldo = Number(loan.balancePendiente || 0);
    const cuota = Number(loan.cuotaSemanal || 0);
    const mora = Number(loan.multasAcumuladas || 0);
    const saldoSinMora = Math.max(0, saldo - mora);
    const cuotaMasMora = cuota + mora;

    const standardTemplate = settings?.plantillaWhatsapp || "Hola {cliente}, te escribo para recordarte que tu balance pendiente es de {moneda}{saldo}. Tu cuota programada es de {moneda}{cuota}. Favor de enviar el abono a la brevedad. ¡Gracias!";
    const defaultMoraTemplate = "Hola {cliente}, te escribo para recordarte que tu préstamo presenta atraso y tiene un saldo pendiente de {moneda}{saldo} (incluye {moneda}{mora} de mora acumulada). Tu cuota programada es de {moneda}{cuota} (cuota + mora: {moneda}{cuota_mas_mora}). Favor regularizar a la brevedad. ¡Gracias!";
    const activeTemplate = mora > 0 ? (settings?.plantillaWhatsappMora?.trim() || defaultMoraTemplate) : standardTemplate;

    let formattedMsg = activeTemplate
      .replace(/\{cliente\}/g, loan.clienteNombre)
      .replace(/\{saldo\}/g, fmt(saldo))
      .replace(/\{cuota\}/g, fmt(cuota))
      .replace(/\{mora\}/g, fmt(mora))
      .replace(/\{saldo_sin_mora\}/g, fmt(saldoSinMora))
      .replace(/\{cuota_mas_mora\}/g, fmt(cuotaMasMora))
      .replace(/\{moneda\}/g, moneda);

    const hasMoraVars = activeTemplate.includes('{mora}') || activeTemplate.includes('{cuota_mas_mora}') || activeTemplate.includes('{saldo_sin_mora}');
    if (mora > 0 && !hasMoraVars) {
      formattedMsg += ` (Incluye ${moneda}${fmt(mora)} de mora acumulada; cuota + mora: ${moneda}${fmt(cuotaMasMora)})`;
    }

    this.shareService.openWhatsAppChat(loan.clienteTelefono, formattedMsg);
  }

  openCreateModal() {
    this.openCreateLoan.emit();
  }

  openEditModal(loan: Loan) {
    this.editLoanData = {
      id: loan.id,
      clienteNombre: loan.clienteNombre,
      clienteTelefono: loan.clienteTelefono,
      montoOriginal: Number(loan.montoOriginal),
      cuotaSemanal: Number(loan.cuotaSemanal),
      diaCobro: Number(loan.diaCobro),
      porcentaje: 50,
      creationMode: 'monto_fijo',
      totalAPagarDirect: Number(loan.totalAPagar),
      fineAmount: loan.fineAmount ? Number(loan.fineAmount) : null,
      fineFrequency: (loan.fineFrequency || FineFrequency.DAILY) as FineFrequency,
      graceDays: Number(loan.graceDays || 0),
      hasFine: !!loan.fineAmount,
      hasPayments: (loan.payments || []).length > 0
    };
    this.showEditModal.set(true);
  }

  async submitEditLoan() {
    if (!this.editLoanData.clienteNombre || !this.editLoanData.clienteTelefono) {
      this.toastService.error('Nombre y Teléfono son requeridos');
      return;
    }

    try {
      const payload: any = {
        clienteNombre: this.editLoanData.clienteNombre,
        clienteTelefono: this.editLoanData.clienteTelefono,
        diaCobro: Number(this.editLoanData.diaCobro),
        hasFine: this.editLoanData.hasFine,
        fineAmount: this.editLoanData.hasFine && this.editLoanData.fineAmount ? Number(this.editLoanData.fineAmount) : null,
        fineFrequency: this.editLoanData.hasFine ? this.editLoanData.fineFrequency : null,
        graceDays: this.editLoanData.hasFine ? Number(this.editLoanData.graceDays) : 0
      };

      if (!this.editLoanData.hasPayments) {
        payload.montoOriginal = Number(this.editLoanData.montoOriginal);
        payload.cuotaSemanal = Number(this.editLoanData.cuotaSemanal);
        payload.totalAPagarDirect = this.editLoanData.creationMode === 'monto_fijo' ? Number(this.editLoanData.totalAPagarDirect) : null;
        payload.porcentaje = this.editLoanData.creationMode === 'porcentaje' ? Number(this.editLoanData.porcentaje) : null;
      }

      await this.loanService.updateLoan(this.editLoanData.id, payload);
      this.showEditModal.set(false);
      this.recalculateCounts();
      this.toastService.success('Préstamo actualizado correctamente');
    } catch (err) {
      this.toastService.error('Error al actualizar el préstamo');
    }
  }

  closeConfirmModal() {
    this.confirmModalConfig.set(null);
  }

  executeConfirmAction() {
    const action = this.confirmModalConfig()?.action;
    if (action) {
      action();
      this.closeConfirmModal();
    }
  }

  performDeleteLoan(loan: Loan) {
    this.confirmModalConfig.set({
      title: 'Eliminar Préstamo',
      message: `¿Está seguro que desea eliminar permanentemente el préstamo de ${loan.clienteNombre} y todos sus abonos asociados? Esta acción no se puede deshacer.`,
      danger: true,
      action: async () => {
        try {
          await this.loanService.deleteLoan(loan.id);
          this.recalculateCounts();
          this.toastService.success('Préstamo eliminado correctamente');
        } catch (err) {
          this.toastService.error('Error al eliminar el préstamo');
        }
      }
    });
  }

  /** Applies a preset chip: sets amount, tipoPago, and tracks mora split for onSubmitAbono */
  applyPreset(preset: { label: string; amount: number; tipoPago?: 'CUOTA_RENTA' | 'ABONO_CAPITAL'; moraAmount?: number; badge?: string; highlight?: boolean }) {
    this.abonoMonto = preset.amount;
    this.activePresetMoraAmount = preset.moraAmount ?? 0;
    if (preset.tipoPago) {
      this.abonoTipoPago = preset.tipoPago;
    }
  }

  getAbonoPresets(loan: Loan): { label: string; amount: number; tipoPago?: 'CUOTA_RENTA' | 'ABONO_CAPITAL'; moraAmount?: number; badge?: string; highlight?: boolean }[] {
    if (!loan) return [];

    type PresetItem = { label: string; amount: number; tipoPago?: 'CUOTA_RENTA' | 'ABONO_CAPITAL'; moraAmount?: number; badge?: string; highlight?: boolean; priority: number };
    const cuota = Number(loan.cuotaSemanal || 0);
    const multas = Number(loan.multasAcumuladas || 0);
    const balance = Number(loan.balancePendiente || 0);
    const isAlquiler = loan.modalidad === 'ALQUILER';
    const tz = this.loanService.settings()?.timezone || 'America/Costa_Rica';
    const diasMinimos = this.loanService.settings()?.diasMinimosPrimerCobro ?? 3;
    const payments = loan.payments || [];
    const raw: PresetItem[] = [];

    if (isAlquiler) {
      // ── ALQUILER ──────────────────────────────────────────────────────────
      if (cuota > 0) {
        raw.push({ label: '1 Renta', amount: cuota, tipoPago: 'CUOTA_RENTA', priority: 1 });
      }

      let rentasAtrasadas = 0;
      if (loan.fechaInicio) {
        const todayStr = getDateStringInTimezone(new Date(), tz);
        const startStr = getDateStringInTimezone(loan.fechaInicio, tz);
        const totalRentaPaid = payments
          .filter((p: any) => p.tipoPago === 'CUOTA_RENTA')
          .reduce((sum: number, p: any) => sum + Number(p.montoAbonado), 0);
        const numPagadas = cuota > 0 ? Math.floor(totalRentaPaid / cuota) : 0;
        const dueDates = getDueDateListFrontend(startStr, todayStr, loan.frecuenciaPago || 'SEMANAL', Number(loan.diaCobro || 1), diasMinimos);
        if (dueDates.length > numPagadas) rentasAtrasadas = dueDates.length - numPagadas;
      }

      const hasOverdueRents = rentasAtrasadas > 0;
      const hasMora = multas > 0;

      if (hasMora) {
        raw.push({
          label: 'Pagar solo Mora',
          amount: multas,
          tipoPago: 'CUOTA_RENTA',
          moraAmount: multas,
          badge: 'MORA',
          priority: 2
        });
      }

      if (hasMora && cuota > 0) {
        raw.push({
          label: '1 Renta + Mora',
          amount: cuota + multas,
          tipoPago: 'CUOTA_RENTA',
          moraAmount: multas,
          badge: 'INCLUYE MORA',
          highlight: rentasAtrasadas <= 1,
          priority: 3
        });
      }

      if (hasOverdueRents && rentasAtrasadas >= 2) {
        const rentasMonto = rentasAtrasadas * cuota;
        const totalAlDia = rentasMonto + multas;
        raw.push({
          label: hasMora ? `Rentas al Día (${rentasAtrasadas}x + mora)` : `${rentasAtrasadas} Rentas al Día`,
          amount: totalAlDia,
          tipoPago: 'CUOTA_RENTA',
          moraAmount: hasMora ? multas : 0,
          ...(hasMora ? { badge: 'INCLUYE MORA' } : {}),
          highlight: true,
          priority: 4
        });
      }

      const totalAbonadoCapital = payments
        .filter((p: any) => p.tipoPago === 'ABONO_CAPITAL')
        .reduce((sum: number, p: any) => sum + Number(p.montoAbonado), 0);
      const capitalRestante = Number(loan.montoOriginal || 0) - totalAbonadoCapital;
      if (capitalRestante > 0) {
        raw.push({ label: 'Liquidar Capital', amount: capitalRestante, tipoPago: 'ABONO_CAPITAL', priority: 5 });
      }
    } else {
      // ── TRADICIONAL ───────────────────────────────────────────────────────
      let cuotasAtrasadas = 0;
      if (loan.fechaInicio) {
        const todayStr = getDateStringInTimezone(new Date(), tz);
        const startStr = getDateStringInTimezone(loan.fechaInicio, tz);
        const totalPaid = payments
          .filter((p: any) => p.tipoPago !== 'CONDONACION_MORA' && p.tipoPago !== 'PAGO_MORA')
          .reduce((sum: number, p: any) => sum + Number(p.montoAbonado), 0);
        const numAbonadas = cuota > 0 ? Math.floor(totalPaid / cuota) : 0;
        const dueDates = getDueDateListFrontend(startStr, todayStr, loan.frecuenciaPago || 'SEMANAL', Number(loan.diaCobro || 1), diasMinimos, Number(loan.totalAPagar || 0), cuota);
        if (dueDates.length > numAbonadas) cuotasAtrasadas = dueDates.length - numAbonadas;
      }

      const hasOverdue = cuotasAtrasadas > 0;
      const hasMora = multas > 0;
      const balanceSinMora = Math.max(0, balance - multas);

      // 1. 1 Cuota (solo si hay saldo sin mora suficiente para justificar cuota)
      if (cuota > 0 && balance > cuota && (!hasMora || balanceSinMora > 0)) {
        raw.push({ label: '1 Cuota', amount: Math.min(cuota, balance), priority: 1 });
      }

      // 2. Pagar solo Mora (siempre que haya mora menor al balance total)
      if (hasMora && multas < balance) {
        raw.push({
          label: 'Pagar solo Mora',
          amount: multas,
          moraAmount: multas,
          badge: 'MORA',
          priority: 2
        });
      }

      // 3. 1 Cuota + Mora (clave en gota a gota cuando debe varias cuotas o mora residual)
      const oneCuotaPlusMora = Math.min(cuota + multas, balance);
      const cuotasMonto = hasOverdue ? Math.min(cuotasAtrasadas * cuota, balanceSinMora) : 0;
      const alDiaAmount = Math.min(cuotasMonto + multas, balance);
      const alDiaEqualsLiquidacion = alDiaAmount >= balance;

      if (hasMora && cuota > 0 && balanceSinMora > 0 && oneCuotaPlusMora < balance) {
        raw.push({
          label: '1 Cuota + Mora',
          amount: oneCuotaPlusMora,
          moraAmount: multas,
          badge: 'INCLUYE MORA',
          highlight: cuotasAtrasadas <= 1 || alDiaEqualsLiquidacion,
          priority: 3
        });
      }

      // 4. Poner al Día (cuando >= 2 cuotas atrasadas y es menor a Liquidación Total)
      if ((hasOverdue && cuotasAtrasadas >= 2) && !alDiaEqualsLiquidacion && alDiaAmount > 0) {
        raw.push({
          label: hasMora ? `Poner al Día (${cuotasAtrasadas} cuotas + mora)` : `${cuotasAtrasadas} Cuotas al Día`,
          amount: alDiaAmount,
          moraAmount: hasMora ? multas : 0,
          ...(hasMora ? { badge: 'INCLUYE MORA' } : {}),
          highlight: true,
          priority: 4
        });
      }

      // 5. Liquidación Total (siempre presente si balance > 0)
      if (balance > 0) {
        raw.push({
          label: 'Liquidación Total',
          amount: balance,
          moraAmount: hasMora ? multas : 0,
          ...(hasMora ? { badge: 'INCLUYE MORA' } : {}),
          highlight: balance <= cuota || (hasOverdue && alDiaEqualsLiquidacion && (!hasMora || oneCuotaPlusMora >= balance)),
          priority: 5
        });
      }
    }

    // Deduplicar por (amount, tipoPago) conservando el de mayor prioridad semántica
    const bestByKey = new Map<string, PresetItem>();
    for (const item of raw) {
      if (item.amount <= 0) continue;
      const key = `${item.amount}_${item.tipoPago || 'DEFAULT'}`;
      const existing = bestByKey.get(key);
      if (!existing || item.priority > existing.priority) {
        bestByKey.set(key, item);
      }
    }

    return raw
      .filter(item => {
        const key = `${item.amount}_${item.tipoPago || 'DEFAULT'}`;
        return bestByKey.get(key) === item;
      })
      .map(({ priority: _p, ...preset }) => preset);
  }

  openAbonoModal(loan: Loan) {
    this.selectedLoanForAbono = loan;
    this.abonoMonto = Number(loan.cuotaSemanal);
    this.abonoNotas = '';
    this.abonoReferencia = '';
    this.abonoComprobanteUrl = '';
    this.abonoMetodoPago = PaymentMethod.EFECTIVO;
    this.abonoTipoPago = loan.modalidad === 'ALQUILER' ? 'CUOTA_RENTA' : 'ABONO_CAPITAL';
    this.showAbonoModal.set(true);
  }

  async onComprobanteSelected(event: any) {
    const file = event?.target?.files?.[0];
    if (!file) return;
    this.uploadingComprobante.set(true);
    try {
      const url = await this.clientService.uploadComprobantePhoto(file);
      this.abonoComprobanteUrl = url;
      this.toastService.success('Comprobante adjuntado');
    } catch (err: any) {
      this.toastService.error(err.message || 'Error al subir el comprobante');
    } finally {
      this.uploadingComprobante.set(false);
      if (event?.target) event.target.value = null;
    }
  }

  async onSubmitAbono(event: Event) {
    event.preventDefault();
    if (!this.selectedLoanForAbono || !this.abonoMonto || this.abonoMonto <= 0) {
      this.toastService.error('Ingrese un abono válido');
      return;
    }

    try {
      const loan = this.selectedLoanForAbono;
      const pendingMora = Number(loan.multasAcumuladas || 0);
      // Financial waterfall: cover pending mora first, then apply remainder to installments/capital
      const moraAmount =
        this.activePresetMoraAmount > 0
          ? this.activePresetMoraAmount
          : Math.min(this.abonoMonto, pendingMora);
      const cuotasAmount = Math.max(0, this.abonoMonto - moraAmount);

      const refToSend = this.abonoMetodoPago !== PaymentMethod.EFECTIVO ? this.abonoReferencia.trim() : '';
      const imgToSend = this.abonoMetodoPago !== PaymentMethod.EFECTIVO ? this.abonoComprobanteUrl : '';

      // Step 1: Pay mora first using PAGO_MORA so it counts for caja and clears multasAcumuladas
      // without advancing installment progress.
      let moraPayment = null;
      if (moraAmount > 0) {
        moraPayment = await this.loanService.addPayment(
          loan.id,
          moraAmount,
          this.abonoNotas || 'Pago de mora atrasada',
          this.abonoMetodoPago,
          PaymentTipo.PAGO_MORA,
          refToSend || undefined,
          imgToSend || undefined
        );
      }

      // Step 2: Register the remainder as an installment/capital payment
      let newPayment = null;
      if (cuotasAmount > 0) {
        newPayment = await this.loanService.addPayment(
          loan.id,
          cuotasAmount,
          this.abonoNotas,
          this.abonoMetodoPago,
          loan.modalidad === 'ALQUILER' ? (this.abonoTipoPago as any) : undefined,
          refToSend || undefined,
          imgToSend || undefined
        );
      }

      this.showAbonoModal.set(false);
      this.activePresetMoraAmount = 0;
      this.lastReceiptMoraAmount.set(moraAmount);
      this.recalculateCounts();
      this.toastService.success(
        moraAmount > 0 && cuotasAmount > 0
          ? 'Mora y abono registrados correctamente'
          : moraAmount > 0
            ? 'Mora registrada correctamente'
            : 'Abono registrado correctamente'
      );

      const updated = this.loans().find(l => l.id === loan.id);
      if (updated) {
        this.selectedStatementLoan = updated;
        this.lastPayment.set(newPayment || moraPayment);
        this.showAsReceipt.set(true);
        this.showStatementModal.set(true);
      }
    } catch (err: any) {
      this.toastService.error(err.error?.error || 'No se pudo aplicar el abono');
    }
  }

  openStatement(loan: Loan) {
    this.openStatementEvent.emit(loan);
  }

  async onDeletePayment(paymentId: string) {
    if (!this.selectedStatementLoan) return;
    this.confirmModalConfig.set({
      title: 'Eliminar Abono',
      message: '¿Está seguro de que desea eliminar este abono? El saldo se recalculará automáticamente.',
      danger: true,
      action: async () => {
        try {
          await this.loanService.deletePayment(this.selectedStatementLoan!.id, paymentId);
          this.toastService.success('Abono eliminado correctamente');

          // Refresh selection to show updated values
          const updated = this.loans().find(l => l.id === this.selectedStatementLoan?.id);
          if (updated) {
            this.selectedStatementLoan = updated;
            this.lastPayment.set(null);
          } else {
            this.showStatementModal.set(false);
          }
          this.recalculateCounts();
        } catch (err: any) {
          this.toastService.error(err.error?.error || 'No se pudo eliminar el abono');
        }
      }
    });
  }

  async exportAndShare() {
    const loan = this.selectedStatementLoan;
    if (!loan) return;

    const isReceipt = !!(this.showAsReceipt() && this.lastPayment());
    const namePrefix = isReceipt ? 'Recibo' : 'EstadoCuenta';

    try {
      await this.shareService.shareElementAsImage({
        elementId: 'statement-card',
        phone: loan.clienteTelefono,
        fileName: `${namePrefix}_${loan.clienteNombre}.png`,
        title: isReceipt ? 'Comprobante de Abono' : 'Estado de Cuenta',
        backgroundColor: '#121212',
        buildMessage: (imageUrl) => {
          const moneda = this.loanService.settings()?.monedaSimbolo || '₡';
          const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
          const mora = Number(loan.multasAcumuladas || 0);
          const saldo = Number(loan.balancePendiente || 0);
          if (isReceipt) {
            const totalOperacion = Number(this.lastPayment()?.montoAbonado || 0) + this.lastReceiptMoraAmount();
            return `Hola ${loan.clienteNombre}, adjunto envío tu comprobante de abono por ${moneda}${fmt(totalOperacion)} (Balance restante: ${moneda}${fmt(saldo)}): ${imageUrl}`;
          }
          const moraNote = mora > 0 ? ` (incluye ${moneda}${fmt(mora)} de mora)` : '';
          return `Hola ${loan.clienteNombre}, adjunto envío tu estado de cuenta digital. Saldo pendiente: ${moneda}${fmt(saldo)}${moraNote}: ${imageUrl}`;
        },
        successToast: isReceipt ? 'Recibo enviado a WhatsApp.' : 'Estado de cuenta enviado.'
      });
    } catch {
      this.toastService.error('Error al exportar el estado de cuenta');
    }
  }

  openCobradoresModal() {
    this.openTeamManagement.emit();
  }

  async onCreateCobrador(event: Event) {
    event.preventDefault();
    if (!this.newCobradorData.nombre || !this.newCobradorData.username || !this.newCobradorData.password) return;

    this.newCobradorData.username = this.newCobradorData.username.trim().toLowerCase();
    this.loadingCobrador.set(true);
    try {
      await this.loanService.createCobrador(this.newCobradorData);
      this.toastService.success('Cobrador agregado al equipo');
      this.newCobradorData = { nombre: '', username: '', password: '', telefono: '+506 ' };

      const list = await this.loanService.getCobradores();
      this.cobradores.set(list);
    } catch (err: any) {
      this.toastService.error(err.error?.error || 'Error al crear cobrador');
    } finally {
      this.loadingCobrador.set(false);
    }
  }

  toggleSub() {
    this.loanService.toggleSubscription().then(() => {
      this.recalculateCounts();
    });
  }

  logout() {
    this.loanService.logout();
  }

  async impersonateCobrador(cobrador: any) {
    try {
      this.toastService.success(`Iniciando suplantación de ${cobrador.nombre}...`);
      await this.adminService.impersonateCobrador(cobrador.id);
    } catch (err) {
      this.toastService.error('Error al suplantar al cobrador');
    }
  }
}
