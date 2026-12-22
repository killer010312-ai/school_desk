import { CheckCircle2, Clock, Mail, MapPin, MessageSquare, Phone, Send, X } from 'lucide-react';
import { useState } from 'react';
import { apiRequest } from '../../lib/api.ts';
import type { PublicSiteContent } from '../../shared/siteContent.ts';
import { ScrollReveal } from '../ui/CinematicMotion.tsx';

interface ContactEnquirySectionProps {
  schoolName: string;
  content: PublicSiteContent;
}

export function ContactEnquirySection({ schoolName, content }: ContactEnquirySectionProps) {
  const [form, setForm] = useState({
    callerName: '',
    email: '',
    phone: '',
    enquiryType: 'Admission' as 'Admission' | 'Campus Visit' | 'General' | 'Feedback',
    gradeInterest: '',
    message: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState<{ referenceNo: string; message: string } | null>(null);
  const [quickOpen, setQuickOpen] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setConfirmation(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ id: number; referenceNo: string; message: string }>('/api/public/enquiries', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      setConfirmation({ referenceNo: res.referenceNo, message: res.message });
      setForm({
        callerName: '',
        email: '',
        phone: '',
        enquiryType: 'Admission',
        gradeInterest: '',
        message: '',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send enquiry right now.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <section id="contact" className="scroll-mt-16 sm:scroll-mt-[72px] bg-slate-50 dark:bg-slate-900/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:py-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
            {/* School Contact Details */}
            <ScrollReveal className="lg:col-span-5 space-y-6">
              <div>
                <p className="text-sm font-semibold text-[#1d4ed8] dark:text-[#e0c37a]">Admissions &amp; Contact</p>
                <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0b1933] dark:text-white [text-wrap:balance]">
                  Begin a Conversation With {schoolName && schoolName !== 'SCHOOLDESK' ? schoolName : 'Our School Office'}
                </h2>
                <p className="mt-3 text-slate-600 dark:text-slate-300 leading-relaxed">
                  Submit an admission enquiry, request a campus tour, or contact administration. Every submission routes directly into the school office enquiry desk and notifies authorized staff.
                </p>
              </div>

              <div className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-800 text-sm">
                <div className="flex items-start gap-3">
                  <MapPin className="h-5 w-5 text-[#c9a24b] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">Campus Address</p>
                    <p className="text-slate-600 dark:text-slate-400">
                      {content.contactAddress || 'Configure campus address in School Settings → Website Content.'}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Phone className="h-5 w-5 text-[#1d4ed8] dark:text-blue-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">Office Telephone</p>
                    <p className="text-slate-600 dark:text-slate-400 font-mono">
                      {content.contactPhone || 'Add telephone number in School Settings'}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Mail className="h-5 w-5 text-[#1d4ed8] dark:text-blue-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">Email Address</p>
                    <p className="text-slate-600 dark:text-slate-400">
                      {content.contactEmail || 'Add admissions email in School Settings'}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Clock className="h-5 w-5 text-[#c9a24b] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">Visiting Hours</p>
                    <p className="text-slate-600 dark:text-slate-400">
                      {content.officeHours || 'Monday – Friday · School Office Hours'}
                    </p>
                  </div>
                </div>
              </div>
            </ScrollReveal>

            {/* Validated Admission & Contact Enquiry Form */}
            <ScrollReveal delayMs={120} className="lg:col-span-7">
              <form
                onSubmit={handleSubmit}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-bold text-[#0b1933] dark:text-white">
                    Admission &amp; General Enquiry
                  </h3>
                  <div className="flex flex-wrap gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                    {(['Admission', 'Campus Visit', 'General', 'Feedback'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setForm({ ...form, enquiryType: t })}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                          form.enquiryType === t
                            ? 'bg-[#0b1933] text-white dark:bg-[#e0c37a] dark:text-[#071226]'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                {confirmation && (
                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-4 flex items-start gap-3 text-sm text-emerald-800 dark:text-emerald-200">
                    <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">Enquiry Submitted · Ref {confirmation.referenceNo}</p>
                      <p className="mt-0.5">{confirmation.message}</p>
                    </div>
                  </div>
                )}

                {error && (
                  <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3.5 text-sm text-red-700 dark:text-red-300">
                    {error}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="enq-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Parent / Visitor Full Name *
                    </label>
                    <input
                      id="enq-name"
                      required
                      value={form.callerName}
                      onChange={(e) => setForm({ ...form, callerName: e.target.value })}
                      placeholder="Full name"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="enq-grade" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Grade / Program of Interest
                    </label>
                    <input
                      id="enq-grade"
                      value={form.gradeInterest}
                      onChange={(e) => setForm({ ...form, gradeInterest: e.target.value })}
                      placeholder="e.g., Grade 8 Residential"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="enq-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Email Address
                    </label>
                    <input
                      id="enq-email"
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="name@example.com"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="enq-phone" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Phone Number
                    </label>
                    <input
                      id="enq-phone"
                      type="tel"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      placeholder="+1 555 0100"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="enq-message" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Message / Enquiry Details *
                  </label>
                  <textarea
                    id="enq-message"
                    required
                    rows={4}
                    value={form.message}
                    onChange={(e) => setForm({ ...form, message: e.target.value })}
                    placeholder="Share your questions about admissions, boarding life, or scheduling a campus visit..."
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white resize-y"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Provide either an email address or phone number.
                  </p>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#0b1933] hover:bg-[#1d4ed8] dark:bg-[#e0c37a] dark:hover:bg-[#edd79b] text-white dark:text-[#071226] text-sm font-semibold transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    <Send className="h-4 w-4" />
                    {submitting ? 'Submitting...' : 'Submit Enquiry'}
                  </button>
                </div>
              </form>
            </ScrollReveal>
          </div>
        </div>
      </section>

      {/* Floating Quick-Contact Control */}
      <div className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-40">
        {quickOpen && (
          <div className="mb-3 w-72 rounded-2xl bg-[#0b1933] text-white border border-white/15 shadow-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="font-display text-sm font-bold">Quick Contact</p>
              <button
                type="button"
                onClick={() => setQuickOpen(false)}
                aria-label="Close quick contact"
                className="p-1 rounded-md text-slate-300 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs text-slate-200">
              {content.contactPhone && (
                <a href={`tel:${content.contactPhone}`} className="flex items-center gap-2 p-2 rounded-lg bg-white/5 hover:bg-white/10">
                  <Phone className="h-4 w-4 text-[#e0c37a]" />
                  <span className="font-mono">{content.contactPhone}</span>
                </a>
              )}
              {content.contactEmail && (
                <a href={`mailto:${content.contactEmail}`} className="flex items-center gap-2 p-2 rounded-lg bg-white/5 hover:bg-white/10">
                  <Mail className="h-4 w-4 text-[#e0c37a]" />
                  <span className="truncate">{content.contactEmail}</span>
                </a>
              )}
              <a
                href="#contact"
                onClick={() => setQuickOpen(false)}
                className="flex items-center justify-center gap-2 w-full py-2 rounded-lg bg-[#e0c37a] text-[#071226] font-semibold hover:bg-[#edd79b] transition-colors"
              >
                Open Admission Enquiry
              </a>
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={() => setQuickOpen((v) => !v)}
          aria-label="Quick contact options"
          className="h-11 w-11 sm:h-12 sm:w-12 rounded-full bg-[#0b1933] hover:bg-[#1d4ed8] text-[#e0c37a] border border-[#c9a24b]/50 shadow-xl flex items-center justify-center transition-colors"
        >
          {quickOpen ? <X className="h-5 w-5" /> : <MessageSquare className="h-5 w-5" />}
        </button>
      </div>
    </>
  );
}
