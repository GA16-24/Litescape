import Virtualization

final class Stop: NSObject, VZVirtualMachineDelegate {
    func guestDidStop(_ virtualMachine: VZVirtualMachine) { exit(0) }
    func virtualMachine(_ virtualMachine: VZVirtualMachine, didStopWithError error: Error) { exit(1) }
}

let args = CommandLine.arguments
let config = VZVirtualMachineConfiguration()
config.cpuCount = 3
config.memorySize = 3072 * 1024 * 1024
let boot = VZLinuxBootLoader(kernelURL: URL(fileURLWithPath: "Image"))
boot.initialRamdiskURL = URL(fileURLWithPath: args[1])
boot.commandLine = "console=hvc0 quiet panic=-1"
config.bootLoader = boot
let serial = VZVirtioConsoleDeviceSerialPortConfiguration()
serial.attachment = VZFileHandleSerialPortAttachment(fileHandleForReading: nil, fileHandleForWriting: .standardOutput)
config.serialPorts = [serial]
config.entropyDevices = [VZVirtioEntropyDeviceConfiguration()]
config.storageDevices = try args.dropFirst(2).map { name in
    let disk = try VZDiskImageStorageDeviceAttachment(url: URL(fileURLWithPath: name), readOnly: name != "build.img")
    return VZVirtioBlockDeviceConfiguration(attachment: disk)
}
try config.validate()
let machine = VZVirtualMachine(configuration: config)
let handler = Stop()
machine.delegate = handler
machine.start { result in
    if case .failure(let error) = result { print(error); exit(1) }
}
dispatchMain()
