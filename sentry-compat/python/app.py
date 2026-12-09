import sentry_sdk
sentry_sdk.init(dsn="https://KEY@in.tasalio.com/PROJECT", release="compat-python@1.0.0", environment="compat-test", traces_sample_rate=0)
sentry_sdk.set_user({"id": "user_python_1"})
sentry_sdk.add_breadcrumb(category="test", message="before the throw (python)", level="info")
def boom():
    raise RuntimeError("sentry-sdk python compat: real raise")
try:
    boom()
except Exception as e:
    sentry_sdk.capture_exception(e)
sentry_sdk.flush(5)
print("sent")
