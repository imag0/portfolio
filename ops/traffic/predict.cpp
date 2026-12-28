// Runs the Nereus RT predictor for other ships on states from build.py.
// In:  id east north course speed turn_rate   (metres, radians, m/s, rad/s), one state per line
// Out: id, then east north radius for every second from 1 to 120
#include "nereus_rt/prediction.hpp"

#include <cstdio>

using namespace nereus_rt;

int main() {
    // AIS calls a position accurate when it is within 10 m.
    constexpr double kAisPositionStdM = 10.0;
    const TrajectoryPredictor predictor;
    long id;
    double east, north, course, speed, turn;
    while (std::scanf("%ld %lf %lf %lf %lf %lf", &id, &east, &north, &course, &speed, &turn) == 6) {
        TrafficVesselTelemetry ship;
        ship.active = 1;
        ship.state = {east, north, course, speed, 0.0, turn};
        ship.sog_mps = speed;
        ship.cog_rad = course;
        ship.pos_std_m = kAisPositionStdM;
        const auto result = predictor.predict_target(ship, PredictionTier::TIER1_KINEMATIC_CTRV, RiskTier::LOW);
        std::printf("%ld", id);
        for (int s = 0; s < kHorizonSteps; ++s)
            std::printf(" %.2f %.2f %.2f", result.trajectory[s * 6], result.trajectory[s * 6 + 1], result.ellipses_p3[s].semi_major_m);
        std::puts("");
    }
}
