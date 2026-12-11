import { Component, OnInit, inject, signal, computed, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LoanService, BusinessSettings, Role, ActivityLog } from '../services/loan.service';
import { CountriesService, Country } from '../services/countries.service';
import { ToastService } from '../services/toast.service';
import { AuditLogListComponent, AuditLogEntry } from '../shared/audit-log-list/audit-log-list.component';
import { DateFieldComponent } from '../shared/date-field/date-field.component';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, AuditLogListComponent, DateFieldComponent],

  template: `
    <!-- Settings Content -->
    <main class="max-w-md md:max-w-xl mx-auto px-4 pb-24 pt-6">
      
      <div class="bg-industrial-dark border border-industrial-border rounded-2xl p-5 space-y-5 shadow-2xl relative overflow-hidden mb-6">
        
        <!-- Industrial stripe -->
        <div class="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-caterpillar via-industrial-black to-caterpillar bg-[length:30px_6px]"></div>

        <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-2 pb-3 border-b border-industrial-border/60">
            <div>
              <h1 class="text-lg font-bold text-white leading-tight tracking-tight uppercase">Configuración</h1>
              <p class="text-[10px] text-caterpillar uppercase tracking-wider font-mono">Ajustes del Negocio</p>
            </div>
            
            <button type="button" (click)="goBack.emit()"
                    class="bg-industrial-surface border border-industrial-border hover:border-caterpillar/40 text-white hover:text-caterpillar text-[10px] font-bold py-2 px-4 rounded-lg transition duration-150 uppercase tracking-wider whitespace-nowrap">
              Cerrar y volver
            </button>
        </div>
          <!-- Tab bar (PRESTAMISTA only) -->
          <div *ngIf="loanService.currentUser()?.rol === Role.PRESTAMISTA" class="flex border-b border-industrial-border mb-5 pt-2">
            <button type="button"
                    (click)="activeTab.set('config')" 
                    [ngClass]="activeTab() === 'config' ? 'text-caterpillar border-caterpillar' : 'text-industrial-muted border-transparent hover:text-caterpillar'"
                    class="px-4 py-2 text-xs font-bold uppercase border-b-2 transition focus:outline-none">
              Configuración
            </button>
            <button type="button"
                    (click)="onActivityTabClick()" 
                    [ngClass]="activeTab() === 'actividades' ? 'text-caterpillar border-caterpillar' : 'text-industrial-muted border-transparent hover:text-caterpillar'"
                    class="px-4 py-2 text-xs font-bold uppercase border-b-2 transition focus:outline-none">
              Actividades
            </button>
          </div>

          <!-- Simple Close for Cobradores settings view -->
          <div *ngIf="loanService.currentUser()?.rol === Role.COBRADOR" class="flex justify-between items-center pb-4 pt-2">
            <h3 class="text-white font-extrabold text-sm uppercase tracking-tight">Configuración de Cuenta</h3>
            <button (click)="goBack.emit()" class="bg-industrial-surface border border-industrial-border hover:border-caterpillar/40 text-caterpillar text-xs font-bold py-1.5 px-3 rounded-lg uppercase tracking-wider transition">Regresar</button>
          </div>

          <!-- Skeleton Loader for Settings Form -->
          <div *ngIf="loanService.currentUser()?.rol === Role.PRESTAMISTA && activeTab() === 'config' && loanService.loading() && !loanService.settings()" class="space-y-4 animate-pulse">
            <div *ngFor="let item of [1, 2, 3, 4, 5]" class="space-y-1.5">
              <div class="h-3 w-32 bg-industrial-surface rounded"></div>
              <div class="h-11 w-full bg-industrial-surface rounded-lg border border-industrial-border"></div>
            </div>
            <div class="h-11 w-full bg-industrial-surface rounded-lg"></div>
          </div>

          <form *ngIf="loanService.currentUser()?.rol === Role.PRESTAMISTA && activeTab() === 'config' && (!loanService.loading() || loanService.settings())" (submit)="saveSettings($event)" class="space-y-3">

            <!-- CATEGORÍA 1: Negocio y Operación (Expandida por defecto) -->
            <div class="border border-industrial-border rounded-xl bg-industrial-dark/40 overflow-hidden">
              <button type="button" (click)="toggleSection('negocio')"
                      class="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-industrial-surface/50 transition">
                <div>
                  <span class="text-xs font-black text-white uppercase tracking-wider block">Negocio y Operación</span>
                  <span class="text-[10px] text-industrial-muted font-mono">Nombre, país, zona horaria y moneda</span>
                </div>
                <svg class="w-4 h-4 text-caterpillar transition-transform duration-200 shrink-0"
                     [class.rotate-180]="expandedSections().negocio"
                     fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              <div [hidden]="!expandedSections().negocio" class="px-4 pb-4 pt-2 space-y-4 border-t border-industrial-border/50">
                <!-- Nombre de Negocio -->
                <div>
                  <label class="block text-xs text-industrial-muted uppercase font-mono mb-1">Nombre del Negocio</label>
                  <input type="text" [(ngModel)]="formData.nombreNegocio" name="nombreNegocio" required 
                         class="w-full bg-industrial-surface border border-industrial-border rounded-lg p-3 text-white text-sm focus:outline-none focus:border-caterpillar">
                  <span class="text-[10px] text-industrial-muted mt-1 block">Aparece en la cabecera del Estado de Cuenta Visual.</span>
                </div>

                <!-- Selector de País (Consumido desde REST Countries API) -->
                <div>
                  <label class="block text-xs text-industrial-muted uppercase font-mono mb-1">País de Operación</label>
                  <div class="group relative flex items-stretch rounded-lg overflow-hidden border border-industrial-border focus-within:border-caterpillar transition-colors duration-150 bg-industrial-surface">
                    <select [ngModel]="selectedCountryCca2()" (ngModelChange)="onCountryChange($event)" name="selectedCountryCca2"
                            class="w-full bg-transparent text-white text-sm px-3 py-3 pr-12 focus:outline-none appearance-none cursor-pointer">
                      <option *ngFor="let country of countriesList()" [value]="country.cca2">
                        {{ country.flag }} {{ country.name.common }} ({{ getCurrencyCode(country) }})
                      </option>
                    </select>
                    <div class="absolute inset-y-0 right-0 flex items-center justify-center w-9 bg-industrial-dark text-caterpillar border-l border-industrial-border pointer-events-none select-none group-hover:bg-caterpillar group-hover:text-industrial-black transition-colors duration-150">
                      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M19 9l-7 7-7-7"></path>
                      </svg>
                    </div>
                  </div>
                  <span class="text-[10px] text-industrial-muted mt-1 block">Al seleccionar el país se configuran automáticamente la moneda y el símbolo.</span>
                </div>

                <!-- Zona Horaria -->
                <div>
                  <label class="block text-xs text-industrial-muted uppercase font-mono mb-1">Zona Horaria (Timezone)</label>
                  <div class="group relative flex items-stretch rounded-lg overflow-hidden border border-industrial-border focus-within:border-caterpillar transition-colors duration-150 bg-industrial-surface">
                    <select [(ngModel)]="formData.timezone" name="timezone" required
                            class="w-full bg-transparent text-white text-sm px-3 py-3 pr-12 focus:outline-none appearance-none cursor-pointer">
                      <option *ngFor="let tz of gmtTimezones" [value]="tz.value">{{ tz.label }}</option>
                    </select>
                    <div class="absolute inset-y-0 right-0 flex items-center justify-center w-9 bg-industrial-dark text-caterpillar border-l border-industrial-border pointer-events-none select-none group-hover:bg-caterpillar group-hover:text-industrial-black transition-colors duration-150">
                      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M19 9l-7 7-7-7"></path>
                      </svg>
                    </div>
                  </div>
                </div>

                <!-- Moneda y Código (Rellenados automáticamente) -->
                <div class="grid grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs text-industrial-muted uppercase font-mono mb-1">Símbolo de Moneda</label>
                    <input type="text" [(ngModel)]="formData.monedaSimbolo" name="monedaSimbolo" required 
                           class="w-full bg-industrial-surface border border-industrial-border rounded-lg p-3 text-white text-sm focus:outline-none focus:border-caterpillar">
                  </div>
                  <div>
                    <label class="block text-xs text-industrial-muted uppercase font-mono mb-1">Código de Moneda</label>
                    <input type="text" [(ngModel)]="formData.monedaCodigo" name="monedaCodigo" required 
                           class="w-full bg-industrial-surface border border-industrial-border rounded-lg p-3 text-white text-sm focus:outline-none focus:border-caterpillar">
                  </div>
                </div>
              </div>
            </div>

            <!-- CATEGORÍA 2: Reglas de Préstamos -->
            <div class="border border-industrial-border rounded-xl bg-industrial-dark/40 overflow-hidden">
              <button type="button" (click)="toggleSection('reglas')"
                      class="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-industrial-surface/50 transition">
                <div>
                  <span class="text-xs font-black text-white uppercase tracking-wider block">Reglas de Préstamos</span>
                  <span class="text-[10px] text-industrial-muted font-mono">Interés base, días mínimos y modalidad</span>
                </div>
                <svg class="w-4 h-4 text-caterpillar transition-transform duration-200 shrink-0"
                     [class.rotate-180]="expandedSections().reglas"
                     fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              <div [hidden]="!expandedSections().reglas" class="px-4 pb-4 pt-2 space-y-4 border-t border-industrial-border/50">
                <!-- Porcentaje de Ganancia por Defecto -->
                <div>
                  <label class="block text-xs text-industrial-muted uppercase font-mono mb-1">Porcentaje de Interés por Defecto (%)</label>
                  <div class="relative">
                    <input type="number" [(ngModel)]="formData.gananciaPorcentaje" name="gananciaPorcentaje" required 
                           class="w-full bg-industrial-surface border border-industrial-border rounded-lg p-3 pr-10 text-white text-sm focus:outline-none focus:border-caterpillar">
                    <span class="absolute right-3 top-3.5 text-xs text-industrial-muted">%</span>
                  </div>
                  <span class="text-[10px] text-industrial-muted mt-1 block">El monto total a pagar al crear préstamos se calculará sumando este porcentaje (Ej: Principal * 1.50 para 50%).</span>
                </div>

                <!-- Días mínimos antes del primer cobro -->
                <div>
                  <label class="block text-xs text-industrial-muted uppercase font-mono mb-1">Días mínimos para primer cobro</label>
                  <div class="relative">
                    <input type="number" [(ngModel)]="formData.diasMinimosPrimerCobro" name="diasMinimosPrimerCobro" required 
                           class="w-full bg-industrial-surface border border-industrial-border rounded-lg p-3 pr-10 text-white text-sm focus:outline-none focus:border-caterpillar">
                    <span class="absolute right-3 top-3.5 text-xs text-industrial-muted font-bold">días</span>
                  </div>
                  <span class="text-[10px] text-industrial-muted mt-1 block">Si el día de cobro pactado queda a menos días de este límite desde la fecha de entrega del préstamo, se pospondrá automáticamente una semana.</span>
                </div>

                <!-- Modalidad Predeterminada de Préstamo -->
                <div>
                  <label class="block text-xs text-industrial-muted uppercase font-mono mb-1">Modalidad Predeterminada de Préstamo</label>
                  <div class="group relative flex items-stretch rounded-lg overflow-hidden border border-industrial-border focus-within:border-caterpillar transition-colors duration-150 bg-industrial-surface">
                    <select [(ngModel)]="formData.modalidadPredeterminada" name="modalidadPredeterminada" required
                            class="w-full bg-transparent text-white text-sm px-3 py-3 pr-12 focus:outline-none appearance-none cursor-pointer">
                      <option value="TRADICIONAL">Tradicional Amortizable</option>
                      <option value="ALQUILER">Alquiler de Dinero</option>
                    </select>
                    <div class="absolute inset-y-0 right-0 flex items-center justify-center w-9 bg-industrial-dark text-caterpillar border-l border-industrial-border pointer-events-none select-none group-hover:bg-caterpillar group-hover:text-industrial-black transition-colors duration-150">
                      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M19 9l-7 7-7-7"></path>
                      </svg>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- CATEGORÍA 3: Plantillas de WhatsApp (Selector único + Cursor guía + Deshacer) -->
            <div class="border border-industrial-border rounded-xl bg-industrial-dark/40 overflow-hidden">
              <button type="button" (click)="toggleSection('whatsapp')"
                      class="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-industrial-surface/50 transition">
                <div>
                  <span class="text-xs font-black text-white uppercase tracking-wider block">Plantillas de WhatsApp</span>
                  <span class="text-[10px] text-industrial-muted font-mono">Mensajes automáticos al día y con mora</span>
                </div>
                <svg class="w-4 h-4 text-caterpillar transition-transform duration-200 shrink-0"
                     [class.rotate-180]="expandedSections().whatsapp"
                     fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              <div [hidden]="!expandedSections().whatsapp" class="px-4 pb-4 pt-3 space-y-3 border-t border-industrial-border/50">
                <!-- Selector de plantilla única -->
                <div class="grid grid-cols-2 gap-2 p-1 rounded-lg bg-industrial-surface border border-industrial-border">
                  <button type="button" (click)="selectWhatsappTab('standard')"
                          [ngClass]="selectedWhatsappTab() === 'standard' ? 'bg-caterpillar text-industrial-black font-black' : 'text-industrial-muted hover:text-white font-bold'"
                          class="py-1.5 px-2 rounded-md text-[11px] uppercase tracking-wide transition">
                    Estándar (Al día)
                  </button>
                  <button type="button" (click)="selectWhatsappTab('mora')"
                          [ngClass]="selectedWhatsappTab() === 'mora' ? 'bg-rose-500 text-white font-black' : 'text-industrial-muted hover:text-white font-bold'"
                          class="py-1.5 px-2 rounded-md text-[11px] uppercase tracking-wide transition">
                    Con Mora
                  </button>
                </div>

                <!-- Barra de acciones rápidas del editor -->
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[10px] font-mono uppercase"
                        [ngClass]="selectedWhatsappTab() === 'mora' ? 'text-rose-400' : 'text-industrial-muted'">
                    {{ selectedWhatsappTab() === 'mora' ? 'Se envía cuando hay mora pendiente' : 'Se envía cuando está al día' }}
                  </span>
                  <div class="flex items-center gap-1.5">
                    <button type="button"
                            (click)="undoTemplateEdit(whatsappEditor)"
                            [disabled]="!canUndoTemplate()"
                            class="px-2 py-0.5 rounded bg-industrial-surface border border-industrial-border text-[10px] font-mono uppercase transition disabled:opacity-35 disabled:cursor-not-allowed text-caterpillar hover:border-caterpillar/60">
                      Deshacer
                    </button>
                    <button type="button"
                            (click)="restoreDefaultTemplate(whatsappEditor)"
                            class="px-2 py-0.5 rounded bg-industrial-surface border border-industrial-border text-[10px] font-mono uppercase text-industrial-muted hover:text-white hover:border-caterpillar/40 transition">
                      Restaurar
                    </button>
                  </div>
                </div>

                <!-- Editor único con indicador visual de cursor guía al arrastrar -->
                <div class="relative">
                  <textarea #whatsappEditor
                            [ngModel]="activeTemplateText"
                            (ngModelChange)="onActiveTemplateChange($event)"
                            [name]="selectedWhatsappTab() === 'mora' ? 'plantillaWhatsappMora' : 'plantillaWhatsapp'"
                            rows="4"
                            required
                            (keydown)="onTemplateKeydown($event, whatsappEditor)"
                            (dragover)="onVarDragOver($event, whatsappEditor)"
                            (dragleave)="dragCaret.set(null); isDraggingOver.set(false)"
                            (drop)="onVarDrop($event, whatsappEditor)"
                            [ngClass]="isDraggingOver() ? 'border-caterpillar ring-1 ring-caterpillar/50' : 'border-industrial-border'"
                            class="w-full bg-industrial-surface border rounded-lg p-3 text-white text-sm focus:outline-none focus:border-caterpillar resize-none transition-colors"></textarea>

                  <!-- Indicador visual de posición exacta al arrastrar -->
                  <div *ngIf="dragCaret()"
                       class="pointer-events-none absolute w-0.5 bg-caterpillar shadow-[0_0_8px_rgba(255,193,7,0.95)] animate-pulse z-20"
                       [style.left.px]="dragCaret()!.left"
                       [style.top.px]="dragCaret()!.top"
                       [style.height.px]="dragCaret()!.height">
                  </div>
                </div>

                <div class="text-[10px] text-industrial-muted space-y-1.5">
                  <p>Arrastra a cualquier punto del texto o toca para insertar (Backspace/Delete borra la variable completa):</p>
                  <div class="flex flex-wrap gap-1.5 font-mono">
                    <button *ngFor="let v of whatsappVariables"
                            type="button"
                            draggable="true"
                            (dragstart)="onVarDragStart($event, v)"
                            (dragend)="onVarDragEnd()"
                            (click)="insertVariableAtCursor(v, whatsappEditor)"
                            title="Arrastrar a una posición o tocar para insertar"
                            class="bg-industrial-surface border border-industrial-border hover:border-caterpillar/60 hover:bg-industrial-dark px-2 py-0.5 rounded text-caterpillar text-[10px] cursor-grab active:cursor-grabbing select-none transition">
                      {{ v }}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- CATEGORÍA 4: Seguridad y Contraseña -->
            <div class="border border-industrial-border rounded-xl bg-industrial-dark/40 overflow-hidden">
              <button type="button" (click)="toggleSection('seguridad')"
                      class="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-industrial-surface/50 transition">
                <div>
                  <span class="text-xs font-black text-white uppercase tracking-wider block">Seguridad y Contraseña</span>
                  <span class="text-[10px] text-industrial-muted font-mono">Actualizar clave de acceso</span>
                </div>
                <svg class="w-4 h-4 text-caterpillar transition-transform duration-200 shrink-0"
                     [class.rotate-180]="expandedSections().seguridad"
                     fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              <div [hidden]="!expandedSections().seguridad" class="px-4 pb-4 pt-3 space-y-3 border-t border-industrial-border/50">
                <div>
                  <label class="block text-xs text-industrial-muted uppercase font-mono mb-1">Contraseña Actual</label>
                  <input type="password" [(ngModel)]="oldPassword" name="oldPassword" class="w-full bg-industrial-surface border border-industrial-border rounded-lg p-3 text-white text-sm focus:outline-none focus:border-caterpillar">
                </div>
                <div>
                  <label class="block text-xs text-industrial-muted uppercase font-mono mb-1">Nueva Contraseña</label>
                  <input type="password" [(ngModel)]="newPassword" name="newPassword" class="w-full bg-industrial-surface border border-industrial-border rounded-lg p-3 text-white text-sm focus:outline-none focus:border-caterpillar">
                </div>
                <div>
                  <label class="block text-xs text-industrial-muted uppercase font-mono mb-1">Confirmar Nueva Contraseña</label>
                  <input type="password" [(ngModel)]="confirmPassword" name="confirmPassword" class="w-full bg-industrial-surface border border-industrial-border rounded-lg p-3 text-white text-sm focus:outline-none focus:border-caterpillar">
                </div>
                <button type="button" (click)="changeUserPassword()" [disabled]="changingPassword()" class="w-full bg-caterpillar text-industrial-black font-black py-3.5 rounded-lg text-xs uppercase hover:bg-caterpillar-dark transition shadow-lg">
                  {{ changingPassword() ? 'Cambiando...' : 'Cambiar Contraseña' }}
                </button>
              </div>
            </div>

            <!-- Actions -->
            <div class="pt-3 flex gap-3">
              <button type="button" (click)="goBack.emit()" 
                      class="flex-1 bg-industrial-surface border border-industrial-border hover:border-caterpillar/40 text-white hover:text-caterpillar text-xs font-bold py-3.5 rounded-lg transition duration-150 uppercase tracking-wider">
                Cerrar y volver
              </button>
              <button type="submit" 
                      class="flex-1 bg-caterpillar hover:bg-caterpillar-dark text-industrial-black py-3.5 rounded-lg font-black uppercase text-xs tracking-wider transition duration-150 shadow-lg">
                Guardar Configuración
              </button>
            </div>

            <!-- Cerrar Sesión (Under Configuración tab) -->
            <div class="pt-4 border-t border-industrial-border/60 mt-4 text-center">
              <button type="button" (click)="logout()"
                      class="w-full flex items-center justify-center gap-2 bg-semantic-red/10 border border-semantic-red/30 hover:bg-semantic-red/20 text-semantic-red py-3 rounded-lg text-xs font-bold uppercase tracking-wider transition duration-150">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
                Cerrar Sesión Activa
              </button>
            </div>
          </form>


          <!-- For Cobradores: show password change & logout directly -->
          <div *ngIf="loanService.currentUser()?.rol === Role.COBRADOR" class="space-y-4">
            <div class="flex items-center gap-2 mb-2">
              <span class="text-[10px] text-caterpillar uppercase font-mono tracking-widest">Cambiar Contraseña</span>
              <div class="flex-1 h-px bg-industrial-border/50"></div>
            </div>
            
            <div class="space-y-3">
              <div>
                <label class="block text-xs text-industrial-muted uppercase font-mono mb-1">Contraseña Actual</label>
                <input type="password" [(ngModel)]="oldPassword" class="w-full bg-industrial-surface border border-industrial-border rounded-lg p-3 text-white text-sm focus:outline-none focus:border-caterpillar">
              </div>
              <div>
                <label class="block text-xs text-industrial-muted uppercase font-mono mb-1">Nueva Contraseña</label>
                <input type="password" [(ngModel)]="newPassword" class="w-full bg-industrial-surface border border-industrial-border rounded-lg p-3 text-white text-sm focus:outline-none focus:border-caterpillar">
              </div>
              <div>
                <label class="block text-xs text-industrial-muted uppercase font-mono mb-1">Confirmar Nueva Contraseña</label>
                <input type="password" [(ngModel)]="confirmPassword" class="w-full bg-industrial-surface border border-industrial-border rounded-lg p-3 text-white text-sm focus:outline-none focus:border-caterpillar">
              </div>
              <button type="button" (click)="changeUserPassword()" [disabled]="changingPassword()" class="w-full bg-caterpillar text-industrial-black font-black py-3.5 rounded-lg text-xs uppercase hover:bg-caterpillar-dark transition shadow-lg">
                {{ changingPassword() ? 'Cambiando...' : 'Cambiar Contraseña' }}
              </button>
            </div>

            <div class="pt-6 border-t border-industrial-border/60 mt-6 text-center">
              <button type="button" (click)="logout()"
                      class="w-full flex items-center justify-center gap-2 bg-semantic-red/10 border border-semantic-red/30 hover:bg-semantic-red/20 text-semantic-red py-3 rounded-lg text-xs font-bold uppercase tracking-wider transition duration-150">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                </svg>
                Cerrar Sesión Activa
              </button>
            </div>
          </div>

          <!-- Actividades Tab (PRESTAMISTA only) -->
          <div *ngIf="loanService.currentUser()?.rol === Role.PRESTAMISTA && activeTab() === 'actividades'" class="space-y-5">
            <!-- Filter Block (Mobile-first vertical stack) -->
            <div class="bg-industrial-dark/50 border border-industrial-border/60 rounded-xl p-4 space-y-3">
              <div class="w-full">
                <label class="block text-[10px] text-industrial-muted uppercase font-mono mb-1">Tipo de Actividad</label>
                <div class="group relative flex items-stretch rounded-lg overflow-hidden border border-industrial-border focus-within:border-caterpillar transition-colors duration-150 bg-industrial-surface">
                  <select [ngModel]="filterTipoEvento()" (ngModelChange)="onFilterChange($event)" name="actividadFiltro"
                          class="w-full bg-transparent text-white text-xs px-3 py-2.5 pr-12 focus:outline-none appearance-none cursor-pointer">
                    <option value="">Todos los eventos</option>
                    <option value="CREAR_LOAN">Crear Préstamo</option>
                    <option value="EDITAR_LOAN">Editar Préstamo</option>
                    <option value="ELIMINAR_LOAN">Eliminar Préstamo</option>
                    <option value="CONDONAR_MORA">Condonación de Mora</option>
                    <option value="CREAR_PAGO">Registro de Pago</option>
                    <option value="AGREGAR_PAGO">Registro de Pago</option>
                    <option value="ELIMINAR_PAGO">Eliminación de Pago</option>
                    <option value="CREAR_COBRADOR">Crear Cobrador</option>
                    <option value="ACTUALIZAR_SETTINGS">Actualizar Configuración</option>
                  </select>

                  <div class="absolute inset-y-0 right-0 flex items-center justify-center w-9 bg-industrial-dark text-caterpillar border-l border-industrial-border pointer-events-none select-none group-hover:bg-caterpillar group-hover:text-industrial-black transition-colors duration-150">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M19 9l-7 7-7-7"></path></svg>
                  </div>
                </div>
              </div>

              <div class="w-full">
                <app-date-field
                  mode="range"
                  label="Rango de Fechas"
                  placeholder="Filtrar fechas"
                  [ngModel]="activityDateRangeValue()"
                  (ngModelChange)="onActivityDateRangeChange($event)">
                </app-date-field>
              </div>

              <div class="pt-1 flex justify-end">
                <button type="button" (click)="clearActivityFilters()" class="w-full sm:w-auto bg-industrial-surface border border-industrial-border hover:bg-industrial-border text-industrial-light text-xs font-bold px-4 py-2.5 rounded-lg transition">
                  Limpiar Filtros
                </button>
              </div>
            </div>




            <!-- Log entries using shared component with pagination -->
            <app-audit-log-list
              [logs]="paginatedLogs()"
              [loading]="loadingLogs()"
              [page]="logsPage()"
              [totalPages]="logsTotalPages()"
              [total]="activityLogs().length"
              [showMeta]="false"
              (pageChange)="onPageChange($event)">
            </app-audit-log-list>
          </div>
        </div>
    </main>
  `
})
export class SettingsComponent implements OnInit {
  Role = Role;
  loanService = inject(LoanService);
  countriesService = inject(CountriesService);
  toastService = inject(ToastService);

  @Output() goBack = new EventEmitter<void>();

  // Tab state
  activeTab = signal<'config' | 'actividades'>('config');

  // Expandable categories (Personal/Business expanded by default)
  expandedSections = signal<Record<'negocio' | 'reglas' | 'whatsapp' | 'seguridad', boolean>>({
    negocio: true,
    reglas: false,
    whatsapp: false,
    seguridad: false
  });

  toggleSection(key: 'negocio' | 'reglas' | 'whatsapp' | 'seguridad') {
    this.expandedSections.update(prev => {
      const willOpen = !prev[key];
      return {
        negocio: false,
        reglas: false,
        whatsapp: false,
        seguridad: false,
        [key]: willOpen
      };
    });
  }

  // WhatsApp template selector, live drag caret, atomic deletion & undo
  readonly whatsappVariables = ['{cliente}', '{cuota}', '{saldo}', '{mora}', '{saldo_sin_mora}', '{cuota_mas_mora}', '{moneda}'];
  readonly defaultStandardTemplate =
    'Hola {cliente}, te escribo para recordarte que tu balance pendiente es de {moneda}{saldo}. Tu cuota programada es de {moneda}{cuota}. Favor de enviar el abono a la brevedad. ¡Gracias!';
  readonly defaultMoraTemplate =
    'Hola {cliente}, te escribo para recordarte que tu préstamo presenta atraso y tiene un saldo pendiente de {moneda}{saldo} (incluye {moneda}{mora} de mora acumulada). Tu cuota programada es de {moneda}{cuota} (cuota + mora: {moneda}{cuota_mas_mora}). Favor regularizar a la brevedad. ¡Gracias!';

  selectedWhatsappTab = signal<'standard' | 'mora'>('standard');
  isDraggingOver = signal<boolean>(false);
  dragCaret = signal<{ index: number; left: number; top: number; height: number } | null>(null);
  private templateHistory: Record<'standard' | 'mora', string[]> = { standard: [], mora: [] };
  private draggingVarToken = '';
  private lastDragClientX = -1;
  private lastDragClientY = -1;

  get activeTemplateField(): 'plantillaWhatsapp' | 'plantillaWhatsappMora' {
    return this.selectedWhatsappTab() === 'mora' ? 'plantillaWhatsappMora' : 'plantillaWhatsapp';
  }

  get activeTemplateText(): string {
    return (this.formData[this.activeTemplateField] as string) || '';
  }

  selectWhatsappTab(tab: 'standard' | 'mora') {
    this.selectedWhatsappTab.set(tab);
    this.dragCaret.set(null);
    this.isDraggingOver.set(false);
  }

  onActiveTemplateChange(value: string) {
    this.formData[this.activeTemplateField] = value;
  }

  canUndoTemplate(): boolean {
    return this.templateHistory[this.selectedWhatsappTab()].length > 0;
  }

  private pushTemplateHistory() {
    const tab = this.selectedWhatsappTab();
    const stack = this.templateHistory[tab];
    const current = this.activeTemplateText;
    if (stack[stack.length - 1] !== current) {
      stack.push(current);
      if (stack.length > 25) stack.shift();
    }
  }

  undoTemplateEdit(textarea: HTMLTextAreaElement) {
    const tab = this.selectedWhatsappTab();
    const prev = this.templateHistory[tab].pop();
    if (prev === undefined) return;
    this.formData[this.activeTemplateField] = prev;
    setTimeout(() => textarea.focus());
  }

  restoreDefaultTemplate(textarea: HTMLTextAreaElement) {
    this.pushTemplateHistory();
    this.formData[this.activeTemplateField] =
      this.selectedWhatsappTab() === 'mora' ? this.defaultMoraTemplate : this.defaultStandardTemplate;
    setTimeout(() => textarea.focus());
  }

  onTemplateKeydown(event: KeyboardEvent, textarea: HTMLTextAreaElement) {
    if (event.key !== 'Backspace' && event.key !== 'Delete') return;
    const start = textarea.selectionStart ?? 0;
    const end = textarea.selectionEnd ?? 0;
    if (start !== end) return;

    const value = this.activeTemplateText;
    const tokenRegex = /\{[a-z_]+\}/g;
    let match: RegExpExecArray | null;
    while ((match = tokenRegex.exec(value)) !== null) {
      const mStart = match.index;
      const mEnd = mStart + match[0].length;
      const hitBackspace = event.key === 'Backspace' && start === mEnd;
      const hitDelete = event.key === 'Delete' && start === mStart;
      if (hitBackspace || hitDelete) {
        event.preventDefault();
        this.pushTemplateHistory();
        this.formData[this.activeTemplateField] = value.slice(0, mStart) + value.slice(mEnd);
        setTimeout(() => {
          textarea.focus();
          textarea.setSelectionRange(mStart, mStart);
        });
        return;
      }
    }
  }

  onVarDragStart(event: DragEvent, token: string) {
    this.draggingVarToken = token;
    this.lastDragClientX = -1;
    this.lastDragClientY = -1;
    if (event.dataTransfer) {
      event.dataTransfer.setData('text/plain', token);
      event.dataTransfer.effectAllowed = 'copy';
    }
  }

  onVarDragEnd() {
    this.isDraggingOver.set(false);
    this.dragCaret.set(null);
    this.draggingVarToken = '';
  }

  onVarDragOver(event: DragEvent, textarea: HTMLTextAreaElement) {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'copy';
    }
    this.isDraggingOver.set(true);
    if (event.clientX === this.lastDragClientX && event.clientY === this.lastDragClientY) {
      return;
    }
    this.lastDragClientX = event.clientX;
    this.lastDragClientY = event.clientY;
    this.dragCaret.set(this.getDropCaretInfo(textarea, event.clientX, event.clientY));
  }

  onVarDrop(event: DragEvent, textarea: HTMLTextAreaElement) {
    event.preventDefault();
    const caret = this.dragCaret() ?? this.getDropCaretInfo(textarea, event.clientX, event.clientY);
    this.isDraggingOver.set(false);
    this.dragCaret.set(null);

    const token = event.dataTransfer?.getData('text/plain') || this.draggingVarToken;
    this.draggingVarToken = '';
    if (!token) return;

    this.insertVariableAtIndex(token, textarea, caret.index, caret.index);
  }

  insertVariableAtCursor(token: string, textarea: HTMLTextAreaElement) {
    const current = this.activeTemplateText;
    const start = typeof textarea.selectionStart === 'number' ? textarea.selectionStart : current.length;
    const end = typeof textarea.selectionEnd === 'number' ? textarea.selectionEnd : current.length;
    this.insertVariableAtIndex(token, textarea, start, end);
  }

  private insertVariableAtIndex(
    token: string,
    textarea: HTMLTextAreaElement,
    start: number,
    end: number
  ) {
    const field = this.activeTemplateField;
    const current = (this.formData[field] as string) || '';
    this.pushTemplateHistory();
    const safeStart = Math.max(0, Math.min(start, current.length));
    const safeEnd = Math.max(safeStart, Math.min(end, current.length));
    this.formData[field] = current.slice(0, safeStart) + token + current.slice(safeEnd);

    const caretPos = safeStart + token.length;
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(caretPos, caretPos);
    });
  }

  private getDropCaretInfo(
    textarea: HTMLTextAreaElement,
    clientX: number,
    clientY: number
  ): { index: number; left: number; top: number; height: number } {
    const value = textarea.value || '';
    const rect = textarea.getBoundingClientRect();
    const style = window.getComputedStyle(textarea);

    const mirror = document.createElement('div');
    mirror.style.position = 'fixed';
    mirror.style.left = `${rect.left}px`;
    mirror.style.top = `${rect.top}px`;
    mirror.style.width = `${rect.width}px`;
    mirror.style.height = `${rect.height}px`;
    mirror.style.boxSizing = style.boxSizing;
    mirror.style.padding = style.padding;
    mirror.style.border = style.border;
    mirror.style.fontFamily = style.fontFamily;
    mirror.style.fontSize = style.fontSize;
    mirror.style.fontWeight = style.fontWeight;
    mirror.style.lineHeight = style.lineHeight;
    mirror.style.letterSpacing = style.letterSpacing;
    mirror.style.whiteSpace = 'pre-wrap';
    mirror.style.wordWrap = 'break-word';
    mirror.style.overflow = 'hidden';
    mirror.style.opacity = '0';
    mirror.style.zIndex = '9999';

    const textNode = document.createTextNode(value);
    mirror.appendChild(textNode);
    document.body.appendChild(mirror);
    mirror.scrollTop = textarea.scrollTop;

    let index = value.length;
    const padLeft = parseFloat(style.paddingLeft) || 12;
    const padTop = parseFloat(style.paddingTop) || 12;
    const lineH = parseFloat(style.lineHeight) || 20;
    let left = padLeft;
    let top = padTop;
    let height = lineH;

    try {
      const doc: any = document;
      if (typeof doc.caretPositionFromPoint === 'function') {
        const pos = doc.caretPositionFromPoint(clientX, clientY);
        if (pos && pos.offsetNode === textNode) {
          index = pos.offset;
        }
      } else if (typeof doc.caretRangeFromPoint === 'function') {
        const range = doc.caretRangeFromPoint(clientX, clientY);
        if (range && range.startContainer === textNode) {
          index = range.startOffset;
        }
      }

      index = Math.max(0, Math.min(index, value.length));
      if (value.length > 0) {
        const measureRange = document.createRange();
        if (index < value.length) {
          measureRange.setStart(textNode, index);
          measureRange.setEnd(textNode, index + 1);
          const cr = measureRange.getBoundingClientRect();
          if (cr.height > 0) {
            left = cr.left - rect.left;
            top = cr.top - rect.top;
            height = cr.height;
          }
        } else {
          measureRange.setStart(textNode, value.length - 1);
          measureRange.setEnd(textNode, value.length);
          const cr = measureRange.getBoundingClientRect();
          if (cr.height > 0) {
            left = cr.right - rect.left;
            top = cr.top - rect.top;
            height = cr.height;
          }
        }
      }
    } finally {
      document.body.removeChild(mirror);
    }

    return {
      index,
      left: Math.max(padLeft, Math.min(left, rect.width - padLeft)),
      top: Math.max(padTop, Math.min(top, rect.height - height)),
      height
    };
  }

  // Activity log state & pagination
  activityLogs = signal<ActivityLog[]>([]);
  filterTipoEvento = signal<string>('');
  filterStartDate = signal<string>('');
  filterEndDate = signal<string>('');
  loadingLogs = signal(false);
  logsPage = signal<number>(1);
  logsLimit = 15;

  activityDateRangeValue = computed(() => ({
    start: this.filterStartDate(),
    end: this.filterEndDate()
  }));


  paginatedLogs = computed<AuditLogEntry[]>(() => {
    const all = this.activityLogs();
    const start = (this.logsPage() - 1) * this.logsLimit;
    return all.slice(start, start + this.logsLimit).map(l => ({
      id: l.id,
      tipoEvento: l.tipoEvento,
      descripcion: l.descripcion,
      fecha: l.fecha,
      ip: l.ip,
      prestamistaId: l.prestamistaId
    }));
  });

  logsTotalPages = computed<number>(() => {
    return Math.ceil(this.activityLogs().length / this.logsLimit) || 1;
  });

  // Signals
  countriesList = signal<Country[]>([]);
  selectedCountryCca2 = signal<string>('CR');

  gmtTimezones = [
    { label: 'GMT -12:00', value: 'Etc/GMT+12' },
    { label: 'GMT -11:00', value: 'Etc/GMT+11' },
    { label: 'GMT -10:00', value: 'Etc/GMT+10' },
    { label: 'GMT -09:00', value: 'Etc/GMT+9' },
    { label: 'GMT -08:00', value: 'Etc/GMT+8' },
    { label: 'GMT -07:00', value: 'Etc/GMT+7' },
    { label: 'GMT -06:00', value: 'Etc/GMT+6' },
    { label: 'GMT -05:00', value: 'Etc/GMT+5' },
    { label: 'GMT -04:00', value: 'Etc/GMT+4' },
    { label: 'GMT -03:00', value: 'Etc/GMT+3' },
    { label: 'GMT -02:00', value: 'Etc/GMT+2' },
    { label: 'GMT -01:00', value: 'Etc/GMT+1' },
    { label: 'GMT ±00:00 (UTC)', value: 'Etc/UTC' },
    { label: 'GMT +01:00', value: 'Etc/GMT-1' },
    { label: 'GMT +02:00', value: 'Etc/GMT-2' },
    { label: 'GMT +03:00', value: 'Etc/GMT-3' },
    { label: 'GMT +04:00', value: 'Etc/GMT-4' },
    { label: 'GMT +05:00', value: 'Etc/GMT-5' },
    { label: 'GMT +06:00', value: 'Etc/GMT-6' },
    { label: 'GMT +07:00', value: 'Etc/GMT-7' },
    { label: 'GMT +08:00', value: 'Etc/GMT-8' },
    { label: 'GMT +09:00', value: 'Etc/GMT-9' },
    { label: 'GMT +10:00', value: 'Etc/GMT-10' },
    { label: 'GMT +11:00', value: 'Etc/GMT-11' },
    { label: 'GMT +12:00', value: 'Etc/GMT-12' }
  ];

  formData: BusinessSettings = {
    monedaSimbolo: '₡',
    monedaCodigo: 'CRC',
    timezone: 'America/Costa_Rica',
    nombreNegocio: 'CAT-LOAN Credit',
    plantillaWhatsapp: '',
    plantillaWhatsappMora: '' as string | null,
    gananciaPorcentaje: 50,
    diasMinimosPrimerCobro: 3,
    modalidadPredeterminada: 'TRADICIONAL' as any
  };

  oldPassword = '';
  newPassword = '';
  confirmPassword = '';
  changingPassword = signal(false);

  async onActivityTabClick() {
    this.activeTab.set('actividades');
    if (this.activityLogs().length === 0) {
      await this.loadActivityLogs();
    }
  }

  async loadActivityLogs() {
    this.loadingLogs.set(true);
    try {
      const logs = await this.loanService.getTenantLogs({
        tipoEvento: this.filterTipoEvento() || undefined,
        startDate: this.filterStartDate() || undefined,
        endDate: this.filterEndDate() || undefined
      });
      this.activityLogs.set(logs);
    } catch (err) {
      this.toastService.error('Error al cargar el registro de actividades');
    } finally {
      this.loadingLogs.set(false);
    }
  }

  async onFilterChange(val: string) {
    this.filterTipoEvento.set(val);
    this.logsPage.set(1);
    await this.loadActivityLogs();
  }

  async onActivityDateRangeChange(range: { start: string; end: string }) {
    const newStart = range?.start || '';
    const newEnd = range?.end || '';
    if (newStart === this.filterStartDate() && newEnd === this.filterEndDate()) {
      return;
    }
    this.filterStartDate.set(newStart);
    this.filterEndDate.set(newEnd);
    this.logsPage.set(1);
    await this.loadActivityLogs();
  }

  async clearActivityFilters() {
    this.filterTipoEvento.set('');
    this.filterStartDate.set('');
    this.filterEndDate.set('');
    this.logsPage.set(1);
    await this.loadActivityLogs();
  }


  onPageChange(page: number) {
    this.logsPage.set(page);
  }

  async changeUserPassword() {
    if (!this.oldPassword || !this.newPassword || !this.confirmPassword) {
      this.toastService.error('Todos los campos son requeridos');
      return;
    }
    if (this.newPassword !== this.confirmPassword) {
      this.toastService.error('Las contraseñas nuevas no coinciden');
      return;
    }
    this.changingPassword.set(true);
    try {
      await this.loanService.changePassword(this.oldPassword, this.newPassword);
      this.toastService.success('Contraseña cambiada exitosamente');
      this.oldPassword = '';
      this.newPassword = '';
      this.confirmPassword = '';
    } catch (err: any) {
      this.toastService.error(err.error?.error || 'Error al cambiar contraseña');
    } finally {
      this.changingPassword.set(false);
    }
  }

  logout() {
    this.loanService.logout();
    this.goBack.emit();
  }

  getMatchedGmtTimezone(tzString: string): string {
    if (!tzString) return 'Etc/GMT+6';
    // If it's already an Etc/GMT or Etc/UTC string, return it directly if in list
    const foundDirect = this.gmtTimezones.find(t => t.value.toLowerCase() === tzString.toLowerCase());
    if (foundDirect) return foundDirect.value;

    if (tzString.toLowerCase() === 'utc' || tzString.toLowerCase() === 'gmt') {
      return 'Etc/UTC';
    }

    try {
      const date = new Date();
      const parts = new Intl.DateTimeFormat('en-US', { timeZone: tzString, timeZoneName: 'longOffset' }).formatToParts(date);
      const offsetPart = parts.find(p => p.type === 'timeZoneName')?.value || ''; // e.g. "GMT-6" or "GMT+1" or "GMT"

      if (offsetPart === 'GMT' || offsetPart === 'UTC') {
        return 'Etc/UTC';
      }

      const match = offsetPart.match(/GMT([+-])(\d+)/);
      if (match) {
        const sign = match[1] === '+' ? '-' : '+'; // Invert sign for Etc/GMT format
        const hours = parseInt(match[2], 10);
        const targetValue = `Etc/GMT${sign}${hours}`;
        const found = this.gmtTimezones.find(t => t.value.toLowerCase() === targetValue.toLowerCase());
        if (found) return found.value;
      }
    } catch (e) {
      console.warn('Error matching timezone offset', e);
    }
    return 'Etc/GMT+6'; // Fallback to GMT-6 (America/Costa_Rica equivalent)
  }

  async ngOnInit() {
    // 1. Load active settings (fetch if not loaded yet)
    if (!this.loanService.settings()) {
      await this.loanService.loadSettings();
    }
    const activeSettings = this.loanService.settings();
    const lenderName = this.loanService.currentUser()?.nombre;
    if (activeSettings) {
      const resolvedBusinessName =
        (!activeSettings.nombreNegocio || activeSettings.nombreNegocio === 'CAT-LOAN Credit') && lenderName
          ? lenderName
          : activeSettings.nombreNegocio;
      this.formData = {
        ...activeSettings,
        nombreNegocio: resolvedBusinessName,
        gananciaPorcentaje: activeSettings.gananciaPorcentaje ?? 50,
        diasMinimosPrimerCobro: activeSettings.diasMinimosPrimerCobro ?? 3,
        modalidadPredeterminada: activeSettings.modalidadPredeterminada || ('TRADICIONAL' as any),
        plantillaWhatsapp: activeSettings.plantillaWhatsapp || this.defaultStandardTemplate,
        plantillaWhatsappMora: activeSettings.plantillaWhatsappMora || this.defaultMoraTemplate
      };
    } else {
      if (lenderName) {
        this.formData.nombreNegocio = lenderName;
      }
      this.formData.plantillaWhatsapp = this.formData.plantillaWhatsapp || this.defaultStandardTemplate;
      this.formData.plantillaWhatsappMora = this.defaultMoraTemplate;
    }
    // Match the stored timezone to one of our simplified GMT options
    this.formData.timezone = this.getMatchedGmtTimezone(this.formData.timezone);

    // 2. Fetch country list
    try {
      const list = await this.countriesService.getCountries();
      this.countriesList.set(list);

      // 3. Match initial dropdown based on saved monedaCodigo
      const matchedCountry = list.find(c => this.getCurrencyCode(c) === this.formData.monedaCodigo);
      if (matchedCountry) {
        this.selectedCountryCca2.set(matchedCountry.cca2);
      } else {
        // Fallback default Costa Rica
        const crCountry = list.find(c => c.cca2 === 'CR');
        if (crCountry) {
          this.selectedCountryCca2.set('CR');
        }
      }
    } catch (err) {
      console.error('Error fetching countries list', err);
    }
  }

  getCurrencyCode(country: Country): string {
    if (country.currencies) {
      return Object.keys(country.currencies)[0];
    }
    return '';
  }

  onCountryChange(cca2: string) {
    this.selectedCountryCca2.set(cca2);
    const country = this.countriesList().find(c => c.cca2 === cca2);
    if (country && country.currencies) {
      const currencyCode = Object.keys(country.currencies)[0];
      const currencySymbol = country.currencies[currencyCode].symbol;

      this.formData.monedaCodigo = currencyCode;
      this.formData.monedaSimbolo = currencySymbol || '$';
    }
  }

  async saveSettings(event: Event) {
    event.preventDefault();
    try {
      await this.loanService.updateSettings(this.formData);
      this.toastService.success('Configuración guardada correctamente');
      this.goBack.emit();
    } catch (err) {
      this.toastService.error('Error al guardar la configuración');
    }
  }
}
