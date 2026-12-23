import { Router } from "express";
import { adminRouter } from "../modules/admin/admin.routes.js";
import { authRouter } from "../modules/auth/auth.routes.js";
import { bookingRouter } from "../modules/booking/booking.routes.js";
import { dashboardRouter } from "../modules/dashboard/dashboard.routes.js";
import { notificationRouter } from "../modules/notification/notification.routes.js";
import { paymentRouter } from "../modules/payment/payment.routes.js";
import { reviewRouter } from "../modules/review/review.routes.js";
import { turfRouter } from "../modules/turf/turf.routes.js";
import { wishlistRouter } from "../modules/wishlist/wishlist.routes.js";
import { healthRouter } from "./health.route.js";

const apiRouter = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/admin", adminRouter);
apiRouter.use("/turfs", turfRouter);
apiRouter.use("/bookings", bookingRouter);
apiRouter.use("/payments", paymentRouter);
apiRouter.use("/dashboard", dashboardRouter);
apiRouter.use("/reviews", reviewRouter);
apiRouter.use("/wishlist", wishlistRouter);
apiRouter.use("/notifications", notificationRouter);

export { apiRouter };
