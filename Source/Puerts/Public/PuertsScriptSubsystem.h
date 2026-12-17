// Copyright (c) 2026 @ChangQing. Licensed under the MIT License.

#pragma once

#include "Subsystems/GameInstanceSubsystem.h"
#include "PuertsScriptSubsystem.generated.h"

namespace puerts
{
	class FJsEnv;
	class FSourceFileWatcher;
}

/** Hosts the project scripts for the lifetime of a game instance. */
UCLASS(MinimalAPI)
class UPuertsScriptSubsystem : public UGameInstanceSubsystem
{
	GENERATED_BODY()

public:
	// ~Begin USubsystem interface.
	PUERTS_API virtual void Initialize(FSubsystemCollectionBase& Collection) override;
	PUERTS_API virtual void Deinitialize() override;
	// ~End USubsystem interface.

private:
	TSharedPtr<puerts::FJsEnv> JsEnv;

#if WITH_EDITOR
	TSharedPtr<puerts::FSourceFileWatcher> SourceFileWatcher;
#endif
};
