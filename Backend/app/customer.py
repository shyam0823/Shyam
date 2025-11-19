from flask import Blueprint, jsonify, request
from .database import get_cursor
from flask import current_app

customer_bp = Blueprint("customer_bp", __name__)

# ------------------------------
# Fetch forms assigned to a specific customer
# ------------------------------
@customer_bp.route("/customer/forms/<int:customer_id>", methods=["GET"])
def get_assigned_forms(customer_id):
    conn, cursor = get_cursor()
    try:
        # Try a few common table/column variants
        candidate_queries = [
            "SELECT f.id AS form_id, f.name AS form_name FROM forms f JOIN assigned_forms af ON af.form_id = f.id WHERE af.customer_id = %s",
            "SELECT f.form_id AS form_id, f.name AS form_name FROM Forms f JOIN AssignedForms af ON af.form_id = f.form_id WHERE af.customer_id = %s",
            "SELECT id AS form_id, name AS form_name FROM forms WHERE assigned_to = %s"
        ]

        rows = []
        for q in candidate_queries:
            try:
                cursor.execute(q, (customer_id,))
                fetched = cursor.fetchall()
                if fetched:
                    rows = fetched
                    break
            except Exception:
                continue

        results = []
        for r in rows:
            # convert row to dict whether tuple or dict
            if isinstance(r, dict):
                form_id = r.get("form_id") or r.get("id")
                form_name = r.get("form_name") or r.get("name")
            else:
                cols = [c[0] for c in cursor.description] if cursor.description else []
                mapped = dict(zip(cols, r)) if cols else {}
                form_id = mapped.get("form_id") or mapped.get("id") or (r[0] if len(r) > 0 else None)
                form_name = mapped.get("form_name") or mapped.get("name") or (r[1] if len(r) > 1 else f"Form {form_id}")

            if not form_id:
                continue

            # Try canonical lower-case fields table, fallback to variants
            try:
                cursor.execute("SELECT field_id, label, type FROM form_fields WHERE form_id = %s", (form_id,))
                field_rows = cursor.fetchall()
            except Exception:
                try:
                    cursor.execute("SELECT FieldID AS field_id, Label AS label, Type AS type FROM FormFields WHERE form_id = %s OR FormID = %s", (form_id, form_id))
                    field_rows = cursor.fetchall()
                except Exception:
                    current_app.logger.exception("Failed to fetch FormFields for %s", form_id)
                    field_rows = []

            normalized_fields = []
            for f in field_rows:
                if isinstance(f, dict):
                    fid = f.get("field_id") or f.get("FieldID") or f.get("id")
                    label = f.get("label") or f.get("Label") or ""
                    ftype = f.get("type") or f.get("Type") or "text"
                else:
                    cols = [c[0] for c in cursor.description] if cursor.description else []
                    try:
                        fm = dict(zip(cols, f))
                        fid = fm.get("field_id") or fm.get("FieldID") or fm.get("id")
                        label = fm.get("label") or fm.get("Label") or ""
                        ftype = fm.get("type") or fm.get("Type") or "text"
                    except Exception:
                        fid = f[0] if len(f) > 0 else None
                        label = f[1] if len(f) > 1 else ""
                        ftype = f[2] if len(f) > 2 else "text"
                normalized_fields.append({"field_id": fid, "label": label, "type": ftype})

            results.append({"form_id": form_id, "form_name": form_name, "fields": normalized_fields})

        return jsonify(results)
    except Exception as e:
        current_app.logger.exception("Error fetching forms for customer_id=%s", customer_id)
        return jsonify({"error": "Failed to load forms", "detail": str(e)}), 500
    finally:
        try:
            cursor.close(); conn.close()
        except Exception:
            pass

# ------------------------------
# Submit a completed form
# ------------------------------
@customer_bp.route("/customer/forms/submit", methods=["POST"])
def submit_form():
    data = request.json
    customer_id = data.get("customer_id")
    form_id = data.get("form_id")
    answers = data.get("answers", {})

    if not (customer_id and form_id and answers):
        return jsonify({"error": "Missing required data"}), 400

    conn, cursor = get_cursor()
    try:
        for field_id, value in answers.items():
            cursor.execute("""
                INSERT INTO FormResponses (customer_id, form_id, field_id, answer)
                VALUES (%s, %s, %s, %s)
            """, (customer_id, form_id, field_id, value))
        conn.commit()
        return jsonify({"message": "Form submitted successfully"})
    except Exception as e:
        print("Error submitting form:", e)
        return jsonify({"error": "Submission failed"}), 500
    finally:
        conn.close()


# ------------------------------
# Book an appointment
# ------------------------------
@customer_bp.route("/customer/appointment", methods=["POST"])
def book_appointment():
    data = request.json
    patient_name = data.get("name")
    patient_email = data.get("email")
    phone_number = data.get("phone")
    appointment_date = data.get("date")
    appointment_time = data.get("time")
    specialist = data.get("doctor")  # maps to Specialist column

    # Validate required fields
    if not all([patient_name, patient_email, phone_number, appointment_date, appointment_time, specialist]):
        return jsonify({"error": "All fields are required"}), 400

    conn, cursor = get_cursor()
    try:
        cursor.execute("""
            INSERT INTO Appointments
            (PatientName, PatientEmail, PhoneNumber, AppointmentDate, AppointmentTime, Specialist)
            VALUES (%s, %s, %s, %s, %s, %s)
        """, (patient_name, patient_email, phone_number, appointment_date, appointment_time, specialist))
        conn.commit()
        return jsonify({"message": "Appointment booked successfully!"})
    except Exception as e:
        print("Error booking appointment:", e)
        return jsonify({"error": "Failed to book appointment"}), 500
    finally:
        conn.close()
