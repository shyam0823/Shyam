import axios from "axios";

export const registerUser = async (formData) => {
  try {
    const response = await axios.post("https://gia-xosi.onrender.com/register", formData, {
      headers: { "Content-Type": "application/json" },
    });
    // Return backend JSON directly for flexibility
    return response.data;
  } catch (error) {
    const message =
      (error.response && error.response.data && error.response.data.message) ||
      "Registration failed due to network or server error.";
    return { success: false, status: "fail", message };
  }
};
