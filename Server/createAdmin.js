require("dotenv").config();
const mongoose = require("mongoose");
const User = require("./models/user");

const run = async () => {
  const { MONGO_URI, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_PHONE } = process.env;

  if (!MONGO_URI || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
    throw new Error("Set MONGO_URI, ADMIN_EMAIL and ADMIN_PASSWORD in .env");
  }

  await mongoose.connect(MONGO_URI);

  const email = ADMIN_EMAIL.trim().toLowerCase();
  let user = await User.findOne({ email });
  const existed = Boolean(user);

  if (!user) {
    user = new User({
      firstName: "System",
      lastName: "Admin",
      email,
      phone: ADMIN_PHONE,
    });
  }

  user.role = "admin";
  user.isActive = true;
  user.password = ADMIN_PASSWORD; // hashed by the pre-save hook
  await user.save();

  console.log(`${existed ? "Updated" : "Created"} admin: ${email}`);
};

run()
  .catch((err) => {
    console.error("Could not create admin:", err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());