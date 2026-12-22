import { PAPER_SIZE_OPTIONS } from '../../utils/print';

// Paper-size dropdown used next to every print button.
export default function PaperSizeSelect({ value, onChange, options = PAPER_SIZE_OPTIONS, size = 'sm', title = 'ขนาดกระดาษสำหรับพิมพ์' }) {
  // Right padding clears the arrow icon (20px wide, 12px from the edge).
  const padding = size === 'sm' ? '6px 36px 6px 10px' : '8px 38px 8px 12px';
  return (
    <select
      className="form-select"
      value={value}
      onChange={e => onChange(e.target.value)}
      title={title}
      aria-label={title}
      style={{ width: 'auto', padding, fontSize: size === 'sm' ? '13px' : undefined }}
    >
      {options.map(option => (
        <option key={option.value} value={option.value}>{option.label}</option>
      ))}
    </select>
  );
}
