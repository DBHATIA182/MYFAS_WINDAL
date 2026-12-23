import React from 'react';
import { ToolbarIconByName } from './ToolbarIcons';

export function GfasToolbarDivider() {
  return <span className="gfas-toolbar-divider" aria-hidden="true" />;
}

/**
 * Compact 28px toolbar button — icon + optional label.
 */
export const GfasToolbarBtn = React.forwardRef(function GfasToolbarBtn(
  {
    icon,
    label,
    iconOnly = false,
    variant = 'secondary',
    type = 'button',
    className = '',
    title,
    children,
    ...rest
  },
  ref
) {
  const showLabel = !iconOnly && (label || children);
  const variantClass =
    variant === 'primary'
      ? 'gfas-toolbar-btn--primary'
      : variant === 'danger'
        ? 'gfas-toolbar-btn--danger'
        : variant === 'export'
          ? 'gfas-toolbar-btn--export'
          : variant === 'excel'
            ? 'gfas-toolbar-btn--excel'
            : variant === 'whatsapp'
              ? 'gfas-toolbar-btn--whatsapp'
              : 'gfas-toolbar-btn--secondary';

  return (
    <button
      ref={ref}
      type={type}
      className={[
        'gfas-toolbar-btn',
        'btn',
        variantClass,
        iconOnly ? 'gfas-toolbar-btn--icon-only' : '',
        variant === 'primary' ? 'btn-primary' : '',
        variant === 'danger' ? 'btn-danger' : '',
        variant === 'export' ? 'btn-export' : '',
        variant === 'excel' ? 'btn-excel' : '',
        variant === 'whatsapp' ? 'btn-whatsapp' : '',
        variant === 'secondary' ? 'btn-secondary' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      title={title || (typeof label === 'string' ? label : undefined)}
      {...rest}
    >
      {icon ? <span className="gfas-toolbar-btn__icon">{ToolbarIconByName(icon)}</span> : null}
      {showLabel ? (
        <span className="gfas-toolbar-btn__label">{children ?? label}</span>
      ) : null}
    </button>
  );
});

export function GfasToolbar({ className = '', children }) {
  return (
    <div className={['gfas-toolbar', 'account-master-screen__toolbar', className].filter(Boolean).join(' ')}>
      {children}
    </div>
  );
}
