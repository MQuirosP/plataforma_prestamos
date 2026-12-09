-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'PRESTAMISTA', 'COBRADOR');

-- CreateEnum
CREATE TYPE "PlanSaaS" AS ENUM ('BRONCE', 'PLATA', 'ORO', 'PLATINO', 'DIAMANTE');

-- CreateEnum
CREATE TYPE "SubscriptionType" AS ENUM ('TRIAL', 'ACTIVE', 'EXPIRED');

-- CreateEnum
CREATE TYPE "LoanStatus" AS ENUM ('ACTIVE', 'PAID');

-- CreateEnum
CREATE TYPE "LoanModalidad" AS ENUM ('TRADICIONAL', 'ALQUILER');

-- CreateEnum
CREATE TYPE "LoanFrecuencia" AS ENUM ('DIARIO', 'SEMANAL', 'QUINCENAL', 'MENSUAL');

-- CreateEnum
CREATE TYPE "PaymentTipo" AS ENUM ('CUOTA_RENTA', 'ABONO_CAPITAL', 'CONDONACION_MORA', 'PAGO_MORA');

-- CreateEnum
CREATE TYPE "FineFrequency" AS ENUM ('DAILY', 'WEEKLY', 'MONTHLY');

-- CreateEnum
CREATE TYPE "MetodoPago" AS ENUM ('EFECTIVO', 'SINPE', 'TRANSFERENCIA');

-- CreateEnum
CREATE TYPE "TipoIdentificacion" AS ENUM ('CEDULA_NACIONAL', 'PASAPORTE', 'RESIDENCIA_DIMEX', 'OTRO');

-- CreateEnum
CREATE TYPE "LiquidacionEstado" AS ENUM ('PENDING', 'LIQUIDATED');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "email" TEXT,
    "telefono" TEXT NOT NULL,
    "rol" "Role" NOT NULL DEFAULT 'PRESTAMISTA',
    "plan" "PlanSaaS" NOT NULL DEFAULT 'BRONCE',
    "suspendido" BOOLEAN NOT NULL DEFAULT false,
    "isTrial" BOOLEAN NOT NULL DEFAULT false,
    "fechaPruebaFin" TIMESTAMP(3),
    "paymentDate" TIMESTAMP(3),
    "prestamistaId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessSettings" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "monedaSimbolo" TEXT NOT NULL DEFAULT '₡',
    "monedaCodigo" TEXT NOT NULL DEFAULT 'CRC',
    "timezone" TEXT NOT NULL DEFAULT 'America/Costa_Rica',
    "nombreNegocio" TEXT NOT NULL DEFAULT 'CAT-LOAN Credit',
    "plantillaWhatsapp" TEXT NOT NULL DEFAULT 'Hola {cliente}, te escribo para recordarte que tu balance pendiente es de {moneda}{saldo}. Tu cuota programada es de {moneda}{cuota}. Favor de enviar el abono a la brevedad. ¡Gracias!',
    "gananciaPorcentaje" INTEGER NOT NULL DEFAULT 50,
    "diasMinimosPrimerCobro" INTEGER NOT NULL DEFAULT 3,
    "modalidadPredeterminada" "LoanModalidad" NOT NULL DEFAULT 'TRADICIONAL',

    CONSTRAINT "BusinessSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaasGlobalConfig" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "defaultTrialDays" INTEGER NOT NULL DEFAULT 14,
    "supportWhatsappNumber" TEXT NOT NULL DEFAULT '50672666369',
    "graceDays" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SaasGlobalConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tipo" "SubscriptionType" NOT NULL DEFAULT 'TRIAL',
    "validUntil" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshToken" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Loan" (
    "id" TEXT NOT NULL,
    "prestamistaId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "montoOriginal" DECIMAL(65,30) NOT NULL,
    "totalAPagar" DECIMAL(65,30) NOT NULL,
    "cuotaSemanal" DECIMAL(65,30) NOT NULL,
    "diaCobro" INTEGER NOT NULL,
    "estado" "LoanStatus" NOT NULL DEFAULT 'ACTIVE',
    "fechaInicio" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fineAmount" DECIMAL(65,30),
    "fineFrequency" "FineFrequency",
    "graceDays" INTEGER NOT NULL DEFAULT 0,
    "multasAcumuladas" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "montoCondonado" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "modalidad" "LoanModalidad" NOT NULL DEFAULT 'TRADICIONAL',
    "frecuenciaPago" "LoanFrecuencia" NOT NULL DEFAULT 'SEMANAL',

    CONSTRAINT "Loan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "montoAbonado" DECIMAL(65,30) NOT NULL,
    "numeroRecibo" TEXT NOT NULL,
    "notas" TEXT,
    "metodoPago" "MetodoPago" NOT NULL DEFAULT 'EFECTIVO',
    "creadoPorId" TEXT,
    "tipoPago" "PaymentTipo" NOT NULL DEFAULT 'ABONO_CAPITAL',
    "fechaPago" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CajaCobrador" (
    "id" TEXT NOT NULL,
    "cobradorId" TEXT NOT NULL,
    "saldoEfectivo" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "saldoSinpe" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "saldoTransferencia" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CajaCobrador_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Liquidacion" (
    "id" TEXT NOT NULL,
    "prestamistaId" TEXT NOT NULL,
    "cobradorId" TEXT NOT NULL,
    "montoEfectivo" DECIMAL(65,30) NOT NULL,
    "montoSinpe" DECIMAL(65,30) NOT NULL,
    "montoTransferencia" DECIMAL(65,30) NOT NULL,
    "montoTotal" DECIMAL(65,30) NOT NULL,
    "estado" "LiquidacionEstado" NOT NULL DEFAULT 'PENDING',
    "notas" TEXT,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Liquidacion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invite" (
    "id" TEXT NOT NULL,
    "prestamistaId" TEXT NOT NULL,
    "rol" "Role" NOT NULL DEFAULT 'COBRADOR',
    "usado" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LogActividadSaaS" (
    "id" TEXT NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tipoEvento" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    "ip" TEXT,
    "prestamistaId" TEXT,

    CONSTRAINT "LogActividadSaaS_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SaaSPlanConfig" (
    "id" TEXT NOT NULL,
    "plan" "PlanSaaS" NOT NULL,
    "maxClientes" INTEGER NOT NULL,
    "maxCobradores" INTEGER NOT NULL,
    "precioMensual" DECIMAL(65,30) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SaaSPlanConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Client" (
    "id" TEXT NOT NULL,
    "prestamistaId" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "telefono" TEXT NOT NULL,
    "tipoIdentificacion" "TipoIdentificacion" DEFAULT 'CEDULA_NACIONAL',
    "numeroIdentificacion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Client_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientDocument" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- CreateIndex
CREATE INDEX "User_prestamistaId_idx" ON "User"("prestamistaId");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessSettings_userId_key" ON "BusinessSettings"("userId");

-- CreateIndex
CREATE INDEX "Subscription_userId_idx" ON "Subscription"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_token_key" ON "RefreshToken"("token");

-- CreateIndex
CREATE INDEX "RefreshToken_userId_idx" ON "RefreshToken"("userId");

-- CreateIndex
CREATE INDEX "Loan_prestamistaId_idx" ON "Loan"("prestamistaId");

-- CreateIndex
CREATE INDEX "Loan_clientId_idx" ON "Loan"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_numeroRecibo_key" ON "Payment"("numeroRecibo");

-- CreateIndex
CREATE INDEX "Payment_loanId_idx" ON "Payment"("loanId");

-- CreateIndex
CREATE INDEX "Payment_creadoPorId_idx" ON "Payment"("creadoPorId");

-- CreateIndex
CREATE UNIQUE INDEX "CajaCobrador_cobradorId_key" ON "CajaCobrador"("cobradorId");

-- CreateIndex
CREATE INDEX "Liquidacion_prestamistaId_idx" ON "Liquidacion"("prestamistaId");

-- CreateIndex
CREATE INDEX "Liquidacion_cobradorId_idx" ON "Liquidacion"("cobradorId");

-- CreateIndex
CREATE INDEX "Invite_prestamistaId_idx" ON "Invite"("prestamistaId");

-- CreateIndex
CREATE INDEX "LogActividadSaaS_prestamistaId_idx" ON "LogActividadSaaS"("prestamistaId");

-- CreateIndex
CREATE UNIQUE INDEX "SaaSPlanConfig_plan_key" ON "SaaSPlanConfig"("plan");

-- CreateIndex
CREATE INDEX "Client_prestamistaId_idx" ON "Client"("prestamistaId");

-- CreateIndex
CREATE INDEX "Client_prestamistaId_nombre_idx" ON "Client"("prestamistaId", "nombre");

-- CreateIndex
CREATE UNIQUE INDEX "Client_prestamistaId_numeroIdentificacion_key" ON "Client"("prestamistaId", "numeroIdentificacion");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_prestamistaId_fkey" FOREIGN KEY ("prestamistaId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessSettings" ADD CONSTRAINT "BusinessSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_prestamistaId_fkey" FOREIGN KEY ("prestamistaId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "Loan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_creadoPorId_fkey" FOREIGN KEY ("creadoPorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CajaCobrador" ADD CONSTRAINT "CajaCobrador_cobradorId_fkey" FOREIGN KEY ("cobradorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Liquidacion" ADD CONSTRAINT "Liquidacion_cobradorId_fkey" FOREIGN KEY ("cobradorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invite" ADD CONSTRAINT "Invite_prestamistaId_fkey" FOREIGN KEY ("prestamistaId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Client" ADD CONSTRAINT "Client_prestamistaId_fkey" FOREIGN KEY ("prestamistaId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientDocument" ADD CONSTRAINT "ClientDocument_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

