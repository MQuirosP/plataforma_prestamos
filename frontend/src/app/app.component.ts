import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LoanService, Role } from './services/loan.service';
import { AdminService } from './services/admin.service';
import { DashboardComponent } from './dashboard/dashboard.component';
import { ExpiredComponent } from './expired/expired.component';
import { SettingsComponent } from './settings/settings.component';
import { LoginComponent } from './login/login.component';
import { OnboardingComponent } from './onboarding/onboarding.component';
import { AdminComponent } from './admin/admin.component';
import { ToastComponent } from './toast/toast.component';
import { CreateLoanComponent } from './create-loan/create-loan.component';
import { EditLoanComponent } from './edit-loan/edit-loan.component';
import { TeamManagementComponent } from './team-management/team-management.component';
import { TrialBannerComponent } from './shared/trial-banner/trial-banner.component';
import { LoanStatementComponent } from './loan-statement/loan-statement.component';
import { ClientsDirectoryComponent } from './clients-directory/clients-directory.component';
import { ClientProfileComponent } from './clients-directory/client-profile.component';
import { Loan, Client } from './services/loan.service';
import { HeaderComponent } from './shared/header/header.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, DashboardComponent, ExpiredComponent, SettingsComponent, LoginComponent, OnboardingComponent, AdminComponent, ToastComponent, CreateLoanComponent, EditLoanComponent, TeamManagementComponent, TrialBannerComponent, LoanStatementComponent, ClientsDirectoryComponent, ClientProfileComponent, HeaderComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent {
  Role = Role;
  loanService = inject(LoanService);
  adminService = inject(AdminService);
  currentScreen = signal<'dashboard' | 'settings' | 'create-loan' | 'edit-loan' | 'team-management' | 'loan-statement' | 'clients-directory' | 'client-profile'>('dashboard');
  selectedLoanForEdit = signal<Loan | null>(null);
  selectedLoanForRenew = signal<Loan | null>(null);
  selectedLoanForStatement = signal<Loan | null>(null);
  selectedClientForProfile = signal<Client | null>(null);

  openCreateLoanScreen(sourceLoan?: Loan | void) {
    this.selectedLoanForRenew.set(sourceLoan || null);
    this.currentScreen.set('create-loan');
  }

  openEditLoanScreen(loan: Loan) {
    this.selectedLoanForEdit.set(loan);
    this.currentScreen.set('edit-loan');
  }

  openStatementScreen(loan: Loan) {
    this.selectedLoanForStatement.set(loan);
    this.currentScreen.set('loan-statement');
  }

  openClientProfile(client: Client) {
    this.selectedClientForProfile.set(client);
    this.currentScreen.set('client-profile');
  }

  onOnboardingFinished() {

    this.loanService.isNewUser.set(false);
    this.loanService.loadLoans();
  }

  returnToAdmin() {
    this.adminService.returnToAdmin();
  }
}
