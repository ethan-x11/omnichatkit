import contextvars

# Stores the approval status extracted from the raw HTTP payload
current_approval_status = contextvars.ContextVar("current_approval_status", default=None)
current_loan_id = contextvars.ContextVar("current_loan_id", default=None)
current_audit_trail = contextvars.ContextVar("current_audit_trail", default=None)
current_thread_id = contextvars.ContextVar("current_thread_id", default=None)
current_user_id = contextvars.ContextVar("current_user_id", default="anonymous")
current_a2ui_history = contextvars.ContextVar("current_a2ui_history", default=None)
