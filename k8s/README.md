Build image: docker build -f docker/Dockerfile -t hospital-management:1.0 .
For kind: kind load docker-image hospital-management:1.0

Apply the namespace, then create a `hospital-auth-secret` Secret in the
`hospital` namespace containing
`ADMIN_EMAIL`, `ADMIN_PASSWORD` (12-128 characters), and `SESSION_SECRET`
(at least 32 characters). Use a secret manager or another secure provisioning
method; do not commit credentials to manifests or source control. The admin
credentials bootstrap an account only on first start.

Apply ConfigMap, PersistentVolumeClaim, Deployment, then Service. SQLite is
configured for one replica; do not scale this Deployment above one replica
or share its SQLite volume between pods.
Check: kubectl get all -n hospital
For a local test: kubectl port-forward svc/hospital-management 8080:3000 -n hospital
The ConfigMap enables Secure cookies by default, so browser sign-in requires
HTTPS. For local port-forward testing only, set `COOKIE_SECURE` to `"false"`.
The NodePort is for a lab only. Production needs TLS and a security review.
Patient and appointment data remain in memory and are not made persistent by
the SQLite account volume.
