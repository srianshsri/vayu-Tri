#pragma once

#include "logic.h"

namespace vayutri {

void storageInit();
SystemConfig storageLoadConfig();
void storageSaveConfig(const SystemConfig& cfg);
OperatingMode storageLoadLastMode();
void storageSaveLastMode(OperatingMode mode);

}  // namespace vayutri
