// DEMO / MOCK INTEGRATION. No external requests, clinical decisions or real fulfillment.
export const wellnessPharmacyService = {
  async verifyPrescription(prescription, patient) {
    if (!patient.fullName || !patient.phone || !patient.email) return { status: 'FAILED', message: 'Complete your patient information first.' };
    if (!prescription.medicines.length || prescription.medicines.some(m => !m.medicineName || !m.strength || !m.dosage || !m.frequency || !m.duration || !Number.isInteger(m.quantity) || m.quantity < 1 || m.orderable === false)) return { status: 'INVALID', message: 'This prescription cannot be ordered through this channel.' };
    const review = prescription.medicines.some(m => m.requiresPharmacistReview);
    return { status: review ? 'REQUIRES_PHARMACIST_REVIEW' : 'VERIFIED', message: review ? 'Pharmacist verification required. You may submit a review request; fulfillment stays blocked until approved.' : 'Demo prescription verification complete.' };
  },
  async createOrder(order) { return { reference: `MOCK-${order.orderId}`, total: order.medicines.reduce((sum, m) => sum + m.quantity * 10, 0) }; },
  async getOrderStatus(order) { return { status: order.status, demo: true }; },
};
