import { PaymentAttemptStatus, PaymentStatus, Role } from "@prisma/client";
import PDFDocument from "pdfkit";
import { prisma } from "../../lib/prisma.js";
import { ApiError } from "../../utils/api-error.js";
import { formatDbDateToYmd } from "../../utils/dhaka-time.js";

interface Actor {
  id: string;
  role: Role;
}

function formatSlotRange(startHour: number, endHour: number): string {
  const formatPart = (h: number) => {
    const norm = ((h % 24) + 24) % 24;
    const period = norm >= 12 ? "PM" : "AM";
    const display = norm % 12 === 0 ? 12 : norm % 12;
    return `${display}:00 ${period}`;
  };
  return `${formatPart(startHour)} - ${formatPart(endHour)}`;
}

export async function createBookingInvoicePdf(actor: Actor, bookingId: string) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: {
      player: { select: { id: true, name: true, email: true, phone: true } },
      turf: {
        select: {
          id: true,
          name: true,
          area: true,
          address: true,
          city: true,
          ownerId: true,
        },
      },
      payments: {
        where: { status: PaymentAttemptStatus.SUCCESS },
        orderBy: { paidAt: "desc" },
        take: 1,
      },
    },
  });

  if (!booking) {
    throw new ApiError(404, "Booking not found");
  }

  const isPlayer = booking.playerId === actor.id;
  const isOwner = booking.turf.ownerId === actor.id;
  const isAdmin = actor.role === Role.ADMIN;
  if (!isPlayer && !isOwner && !isAdmin) {
    throw new ApiError(404, "Booking not found");
  }

  if (booking.paymentStatus !== PaymentStatus.PAID) {
    throw new ApiError(400, "Invoice is only available for paid bookings");
  }

  const payment = booking.payments[0];
  const invoiceNo = payment?.transactionId ?? booking.id;
  const paidAtText = payment?.paidAt
    ? payment.paidAt.toISOString().replace("T", " ").slice(0, 19) + " UTC"
    : booking.updatedAt.toISOString().replace("T", " ").slice(0, 19) + " UTC";

  const doc = new PDFDocument({ size: "A4", margin: 50 });

  // Header band
  doc.rect(0, 0, doc.page.width, 96).fill("#052E16");
  doc
    .fillColor("#FAFAF8")
    .font("Helvetica-Bold")
    .fontSize(22)
    .text("PITCHORA", 50, 30);
  doc
    .font("Helvetica")
    .fontSize(10)
    .fillColor("#A3E635")
    .text("Smart Turf Booking — Payment Invoice", 50, 58);

  doc.fillColor("#0A0F0D").font("Helvetica-Bold").fontSize(16).text("INVOICE", 50, 125);

  doc
    .font("Helvetica")
    .fontSize(10)
    .fillColor("#525B56")
    .text(`Invoice No: ${invoiceNo}`, 50, 150)
    .text(`Booking ID: ${booking.id}`, 50, 166)
    .text(`Paid At: ${paidAtText}`, 50, 182)
    .text(`Payment Status: ${booking.paymentStatus}`, 50, 198);

  // Divider
  doc
    .moveTo(50, 224)
    .lineTo(doc.page.width - 50, 224)
    .strokeColor("#E2E6E3")
    .stroke();

  // Player & Turf info
  doc
    .font("Helvetica-Bold")
    .fontSize(11)
    .fillColor("#0A0F0D")
    .text("Billed To", 50, 242)
    .text("Turf Venue", 310, 242);

  doc
    .font("Helvetica")
    .fontSize(10)
    .fillColor("#333333")
    .text(booking.player.name, 50, 260)
    .text(booking.player.email, 50, 276);
  if (booking.player.phone) {
    doc.text(booking.player.phone, 50, 292);
  }

  doc
    .text(booking.turf.name, 310, 260)
    .text(`${booking.turf.area}, ${booking.turf.city}`, 310, 276)
    .text(booking.turf.address, 310, 292, { width: 230 });

  // Line item table
  const tableTop = 340;
  doc.rect(50, tableTop, doc.page.width - 100, 28).fill("#F2F4F1");
  doc
    .font("Helvetica-Bold")
    .fontSize(10)
    .fillColor("#0A0F0D")
    .text("Description", 62, tableTop + 9)
    .text("Date & Slot", 260, tableTop + 9)
    .text("Amount", 460, tableTop + 9, { width: 75, align: "right" });

  const rowTop = tableTop + 40;
  const bookingDate = formatDbDateToYmd(booking.bookingDate);
  const slotRange = formatSlotRange(booking.startHour, booking.endHour);

  doc
    .font("Helvetica")
    .fontSize(10)
    .fillColor("#0A0F0D")
    .text(`1-Hour Turf Booking (${booking.turf.name})`, 62, rowTop, {
      width: 190,
    })
    .text(`${bookingDate}\n${slotRange}`, 260, rowTop)
    .text(`BDT ${booking.totalPrice.toLocaleString("en-US")}`, 460, rowTop, {
      width: 75,
      align: "right",
    });

  doc
    .moveTo(50, rowTop + 42)
    .lineTo(doc.page.width - 50, rowTop + 42)
    .strokeColor("#E2E6E3")
    .stroke();

  doc
    .font("Helvetica-Bold")
    .fontSize(12)
    .fillColor("#052E16")
    .text("Total Paid", 340, rowTop + 58)
    .text(`BDT ${booking.totalPrice.toLocaleString("en-US")}`, 445, rowTop + 58, {
      width: 90,
      align: "right",
    });

  doc
    .font("Helvetica")
    .fontSize(9)
    .fillColor("#525B56")
    .text(
      "Thank you for booking with Pitchora. Find your turf. Book your hour. Play your game.",
      50,
      doc.page.height - 80,
      { align: "center", width: doc.page.width - 100 },
    );

  doc.end();

  return {
    filename: `pitchora-invoice-${invoiceNo}.pdf`,
    doc,
  };
}
