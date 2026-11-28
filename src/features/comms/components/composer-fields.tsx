'use client';

// Template, subject, merge tags and body. Rendered inside the compose Form.

import { useFormContext } from 'react-hook-form';
import { Alert, Checkbox, FormField, MenuButton, SectionCard, Select, Textarea, TextInput } from '@/components/ui';
import { EMAIL_TEMPLATES } from '../domain/email-templates';
import { MERGE_FIELDS, type MergeCheck } from '../domain/merge';
import type { Compose } from '../domain/compose';

const labelOf = (tag: string) => MERGE_FIELDS.find((f) => f.tag === tag)?.label ?? tag;

export function ComposerFields({ check, disabled }: { check: MergeCheck; disabled: boolean }) {
  const form = useFormContext<Compose>();
  const insert = (tag: string) => {
    const body = form.getValues('body') ?? '';
    form.setValue('body', `${body}{${tag}}`, { shouldDirty: true });
  };
  return (
    <SectionCard
      title="2. Nội dung thư"
      subtitle="Biến trong ngoặc nhọn, như {ho_ten}, được thay bằng thông tin của từng người nhận"
      icon="file-text"
      actions={
        <MenuButton
          label="Chèn biến"
          icon="plus"
          items={MERGE_FIELDS.map((f) => ({ id: f.tag, label: `${f.label} {${f.tag}}`, disabled, onSelect: () => insert(f.tag) }))}
        />
      }
    >
      <div className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <FormField label="Mẫu thư" name="templateKey" hint="Đổi mẫu sẽ thay tiêu đề và nội dung đang soạn">
            <Select name="templateKey" options={EMAIL_TEMPLATES.map((t) => ({ value: t.key, label: t.label }))} />
          </FormField>
          <FormField label="Tiêu đề thư" name="subject" required>
            <TextInput name="subject" autoComplete="off" />
          </FormField>
        </div>
        <div className="space-y-1">
          <FormField label="Nội dung thư" name="body" required hint="Mã HTML. Biến được chèn vào cuối nội dung. Thư được làm sạch trước khi gửi: không chạy script, không nhúng nội dung ngoài.">
            <Textarea name="body" rows={14} />
          </FormField>
          {check.missing.length > 0 && (
            <p className="text-xs text-warning-ink">{`Chưa có dữ liệu cho: ${check.missing.map(labelOf).join(', ')}. Các biến này sẽ để trống trong thư.`}</p>
          )}
        </div>
        {check.unknown.length > 0 && (
          <Alert tone="warning" title="Có biến không được hỗ trợ">
            {`Các biến sau sẽ được gửi nguyên văn: ${check.unknown.map((t) => `{${t}}`).join(', ')}`}
          </Alert>
        )}
        <div className="grid items-start gap-4 md:grid-cols-2">
          <FormField label="Số điện thoại liên hệ" name="contactPhone" hint="Điền vào biến {sdt_lien_he}">
            <TextInput name="contactPhone" type="tel" placeholder="Ví dụ: 0912.345.678" />
          </FormField>
          <Checkbox name="attachQr" label="Đính kèm thẻ check-in có mã QR của từng khách" description="Chỉ khách trong danh sách khách mời có mã check-in; người nhận tự nhập không có thẻ." />
        </div>
      </div>
    </SectionCard>
  );
}
