from flask import Flask, request, jsonify, Blueprint
import psycopg2
import datetime
from app.database import get_cursor  # must return psycopg2 conn, cursor

Appointment_bp = Blueprint('Appointment', __name__)

# ---------------------- Utility ---------------------- #

def fetch_all(query, params=None):
    """Helper to fetch rows from DB and return as list of dicts"""
    conn, cursor = get_cursor()
    try:
        cursor.execute(query, params or [])
        columns = [col[0] for col in cursor.description]
        return [dict(zip(columns, row)) for row in cursor.fetchall()]
    finally:
        cursor.close()
        conn.close()


def parse_local_date(date_str):
    """Convert 'YYYY-MM-DD' or 'MM/DD/YYYY' to a Python date"""
    if not date_str:
        return None
    try:
        return datetime.datetime.strptime(date_str, "%Y-%m-%d").date()
    except ValueError:
        try:
            return datetime.datetime.strptime(date_str, "%m/%d/%Y").date()
        except ValueError:
            raise ValueError(f"Invalid date format: {date_str}")


def parse_time(time_str):
    """Ensure time is stored as HH:MM:SS"""
    if not time_str:
        return None
    try:
        if len(time_str.split(":")) == 2:
            return datetime.datetime.strptime(time_str, "%H:%M").time()
        return datetime.datetime.strptime(time_str, "%H:%M:%S").time()
    except Exception:
        raise ValueError(f"Invalid time format: {time_str}")


# ---------------------- ROUTES ---------------------- #
@Appointment_bp.route('/book_appointment', methods=['POST'])
def book_appointment():
    try:
        data = request.get_json() or {}

        patient_name = (data.get('patient_name') or '').strip()
        patient_email = (data.get('patient_email') or '').strip().lower()
        phone_number = (data.get('phone_number') or '').strip()
        appointment_date_raw = (data.get('appointment_date') or '').strip()
        appointment_time_raw = (data.get('appointment_time') or '').strip()
        specialist = (data.get('specialist') or '').strip()

        if not all([patient_name, patient_email, phone_number,
                    appointment_date_raw, appointment_time_raw, specialist]):
            return jsonify({'error': 'Missing required fields'}), 400
        
        appointment_date = parse_local_date(appointment_date_raw)
        appointment_time = parse_time(appointment_time_raw)
        
        print("📅 appointment_date:", appointment_date)
        print("⏰ appointment_time:", appointment_time)
        print("👨‍⚕️ specialist:", specialist)

        
        print("DEBUG types:")
        print("appointment_date:", appointment_date, type(appointment_date))
        print("appointment_time:", appointment_time, type(appointment_time))
        print("specialist:", specialist, type(specialist))

        conn, cursor = get_cursor()

        # Check slot uniqueness
        cursor.execute("""
            SELECT COUNT(1)
            FROM appointments
            WHERE appointment_date = %s
              AND appointment_time = %s
              AND LOWER(COALESCE(specialist, '')) = LOWER(%s)
        """, (appointment_date, appointment_time, specialist))
        row = cursor.fetchone()
        slot_count = int(row['count'])

        if slot_count > 0:
            cursor.close(); conn.close()
            return jsonify({
                'error': f"No availability for {appointment_time.strftime('%H:%M')} on {appointment_date} ({specialist})."
            }), 409

        # Prevent duplicate booking by same patient
        cursor.execute("""
            SELECT COUNT(1)
            FROM appointments
            WHERE appointment_date = %s
              AND appointment_time = %s
              AND LOWER(COALESCE(specialist, '')) = LOWER(%s)
              AND LOWER(patient_email) = LOWER(%s)
        """, (appointment_date, appointment_time, specialist, patient_email))
        row = cursor.fetchone()
        patient_dup_count = int(row['count'])

        if patient_dup_count > 0:
            cursor.close(); conn.close()
            return jsonify({'error': 'You already have an appointment at that time.'}), 409

        # Insert appointment
        cursor.execute("""
            INSERT INTO appointments
                (patient_name, patient_email, phone_number,
                 appointment_date, appointment_time, specialist,
                 status, submitted_at)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
        """, (
            patient_name,
            patient_email,
            phone_number,
            appointment_date,
            appointment_time,
            specialist,
            "Pending",
            datetime.datetime.now()
        ))
        conn.commit()

        cursor.close(); conn.close()
        return jsonify({'message': 'Appointment booked successfully!'}), 201

    except ValueError as ve:
        return jsonify({'error': str(ve)}), 400
    except psycopg2.Error as ex:
        return jsonify({'error': f'Database error: {ex}'}), 500
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@Appointment_bp.route('/appointment', methods=['GET'])
def get_appointment():
    try:
        name = (request.args.get('name') or '').strip()
        email = (request.args.get('email') or '').strip().lower()
        phone = (request.args.get('phone') or '').strip()
        upcoming = request.args.get('upcoming', '0').strip() != '0'

        conn, cursor = get_cursor()

        or_parts = []
        params = []
        if email:
            or_parts.append("LOWER(patient_email) = LOWER(%s)")
            params.append(email)
        if phone:
            or_parts.append("phone_number = %s")
            params.append(phone)
        if name:
            or_parts.append("(LOWER(patient_name) = LOWER(%s) OR LOWER(patient_name) LIKE LOWER(%s))")
            params.extend([name, name + '%'])

        where_sql = ""
        if or_parts:
            where_sql = "WHERE (" + " OR ".join(or_parts) + ")"

        # ✅ FIXED: valid WHERE fragment (removed stray parenthesis)
        if upcoming:
            where_sql += (" AND " if where_sql else "WHERE ") + \
                "to_timestamp(appointment_date::text || ' ' || appointment_time::text, 'YYYY-MM-DD HH24:MI:SS') >= NOW()"

        sql = (
            "SELECT appointment_id, patient_name, patient_email, phone_number, "
            "appointment_date, appointment_time, specialist, status, submitted_at "
            "FROM appointments "
            + where_sql + " "
            "ORDER BY appointment_date ASC, appointment_time ASC"
        )

        cursor.execute(sql, params)
        rows = cursor.fetchall()

        result = []
        for record in rows:
            # Safely convert date/time objects to strings
            if isinstance(record.get("appointment_date"), (datetime.date, datetime.datetime)):
                record["appointment_date"] = record["appointment_date"].strftime("%Y-%m-%d")
            if isinstance(record.get("appointment_time"), datetime.time):
                record["appointment_time"] = record["appointment_time"].strftime("%H:%M:%S")
            if isinstance(record.get("submitted_at"), datetime.datetime):
                record["submitted_at"] = record["submitted_at"].strftime("%Y-%m-%d %H:%M:%S")

            # ✅ FIXED: don't pop; mirror appointment_id to id so frontend gets a numeric id
            record["id"] = record.get("appointment_id")

            record["date"] = record["appointment_date"]
            record["time"] = record["appointment_time"]
            record["doctor"] = record.get("specialist", "")
            record["status"] = record.get("status") or "Pending"
            result.append(record)

        cursor.close(); conn.close()
        return jsonify(result), 200

    except psycopg2.Error as ex:
        return jsonify({'error': f'Database error: {ex}'}), 500
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@Appointment_bp.route('/appointment/<int:appointment_id>/postpone', methods=['PUT', 'PATCH'])
def postpone_appointment(appointment_id):
    try:
        print("📩 Incoming appointment_id:", appointment_id)
        data = request.get_json() or {}
        print("📦 Request data:", data)
        
        new_date_raw = data.get('appointment_date')
        new_time_raw = data.get('appointment_time')
        reason = data.get('reason')

        if not new_date_raw or not new_time_raw:
            return jsonify({'error': 'appointment_date and appointment_time are required'}), 400

        # ✅ Parse new date and time
        new_date = parse_local_date(new_date_raw)
        new_time = parse_time(new_time_raw)
        print("✅ Parsed date/time:", new_date, new_time)

        # ✅ Connect to DB
        conn, cursor = get_cursor()

        # ✅ Check if appointment exists
        cursor.execute(
            "SELECT COUNT(1) AS count FROM appointments WHERE appointment_id = %s",
            (appointment_id,)
        )
        result = cursor.fetchone()
        print("🔍 Appointment check result:", result)

        count = 0
        if result:
            count = result.get('count', 0)  # RealDictCursor returns a dict

        if count == 0:
            cursor.close(); conn.close()
            return jsonify({'error': f'Appointment {appointment_id} not found'}), 404

        # ✅ Update appointment date/time
        cursor.execute("""
            UPDATE appointments
               SET appointment_date = %s,
                   appointment_time = %s,
                   status = COALESCE(status, 'Pending')
             WHERE appointment_id = %s
        """, (new_date, new_time, appointment_id))
        conn.commit()

        # ✅ Fetch updated record
        cursor.execute("""
            SELECT appointment_id, patient_name, patient_email, phone_number,
                   appointment_date, appointment_time, specialist, status, submitted_at
              FROM appointments
             WHERE appointment_id = %s
        """, (appointment_id,))
        record = cursor.fetchone()  # Already a dict with RealDictCursor

        cursor.close(); conn.close()

        if not record:
            return jsonify({'error': 'Updated record not found'}), 404

        # ✅ Format date/time fields
        if isinstance(record.get("appointment_date"), (datetime.date, datetime.datetime)):
            record["appointment_date"] = record["appointment_date"].strftime("%Y-%m-%d")
        if isinstance(record.get("appointment_time"), datetime.time):
            record["appointment_time"] = record["appointment_time"].strftime("%H:%M:%S")
        if isinstance(record.get("submitted_at"), datetime.datetime):
            record["submitted_at"] = record["submitted_at"].strftime("%Y-%m-%d %H:%M:%S")

        # ✅ Mirror appointment_id to id for the client
        record["id"] = record.get("appointment_id")
        record["purpose"] = reason or "Regular appointment"

        return jsonify({
            "message": "Appointment postponed successfully.",
            "appointment": record
        }), 200

    except ValueError as ve:
        return jsonify({'error': str(ve)}), 400
    except psycopg2.Error as ex:
        return jsonify({'error': f'Database error: {ex}'}), 500
    except Exception as e:
        return jsonify({'error': str(e)}), 500



@Appointment_bp.route('/appointment/<int:appointment_id>', methods=['DELETE'])
def cancel_appointment(appointment_id):
    try:
        conn, cursor = get_cursor()
        cursor.execute("DELETE FROM appointments WHERE appointment_id = %s", (appointment_id,))
        rows = cursor.rowcount
        conn.commit()
        cursor.close(); conn.close()

        if rows == 0:
            return jsonify({'error': f'Appointment {appointment_id} not found'}), 404

        return jsonify({'ok': True, 'deleted': appointment_id}), 200

    except psycopg2.Error as ex:
        return jsonify({'error': f'Database error: {ex}'}), 500
    except Exception as e:
        return jsonify({'error': str(e)}), 500
