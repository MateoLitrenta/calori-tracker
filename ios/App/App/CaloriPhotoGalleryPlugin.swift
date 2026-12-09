import Capacitor
import ImageIO
import PhotosUI
import UniformTypeIdentifiers
import UIKit

final class CaloriBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(CaloriPhotoGalleryPlugin())
    }
}

@objc(CaloriPhotoGalleryPlugin)
public final class CaloriPhotoGalleryPlugin: CAPPlugin, CAPBridgedPlugin, PHPickerViewControllerDelegate {
    public let identifier = "CaloriPhotoGalleryPlugin"
    public let jsName = "CaloriPhotoGallery"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cameraAvailable", returnType: CAPPluginReturnPromise)
    ]

    private struct Selection {
        let id: String
        let call: CAPPluginCall
        let picker: PHPickerViewController
    }

    private var selection: Selection?
    private var load: Progress?

    @objc func pick(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.selection == nil, let id = call.getString("requestId"),
                  let presenter = self.bridge?.viewController,
                  presenter.viewIfLoaded?.window != nil, presenter.presentedViewController == nil else {
                call.resolve(["status": "unavailable"])
                return
            }
            // A configuration without a PHPhotoLibrary only receives the chosen item.
            var configuration = PHPickerConfiguration()
            configuration.filter = .images
            configuration.selectionLimit = 1
            configuration.preferredAssetRepresentationMode = .current
            let picker = PHPickerViewController(configuration: configuration)
            picker.modalPresentationStyle = .fullScreen
            picker.delegate = self
            self.selection = Selection(id: id, call: call, picker: picker)
            presenter.present(picker, animated: true)
        }
    }

    @objc func cancel(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let current = self.selection, current.id == call.getString("requestId") {
                self.load?.cancel()
                self.complete(current.id, status: "cancelled")
                if current.picker.presentingViewController != nil { current.picker.dismiss(animated: true) }
            }
            call.resolve()
        }
    }

    @objc func cameraAvailable(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            call.resolve(["available": UIImagePickerController.isSourceTypeAvailable(.camera)])
        }
    }

    public func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        guard let current = selection, current.picker === picker else { return }
        picker.dismiss(animated: true) {
            guard self.selection?.id == current.id else { return }
            guard let provider = results.first?.itemProvider else {
                self.complete(current.id, status: "cancelled")
                return
            }
            guard let type = provider.registeredTypeIdentifiers.first(where: { UTType($0)?.conforms(to: .image) == true }) else {
                self.complete(current.id, status: "unsupported")
                return
            }
            self.load = provider.loadFileRepresentation(forTypeIdentifier: type) { url, _ in
                // The system's temporary URL is valid only during this callback.
                let image = url.flatMap(Self.jpeg)
                DispatchQueue.main.async {
                    if let image {
                        self.complete(current.id, status: "selected", image: image)
                    } else {
                        self.complete(current.id, status: url == nil ? "failed" : "unsupported")
                    }
                }
            }
        }
    }

    private func complete(_ id: String, status: String, image: String? = nil) {
        guard let current = selection, current.id == id else { return }
        selection = nil
        load = nil
        var result = ["status": status]
        if let image { result["image"] = image }
        current.call.resolve(result)
    }

    private static func jpeg(_ url: URL) -> String? {
        guard url.isFileURL,
              let size = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize,
              size > 0, size <= 64 * 1024 * 1024,
              let input = CGImageSourceCreateWithURL(url as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary),
              let properties = CGImageSourceCopyPropertiesAtIndex(input, 0, nil) as? [CFString: Any],
              let width = (properties[kCGImagePropertyPixelWidth] as? NSNumber)?.doubleValue,
              let height = (properties[kCGImagePropertyPixelHeight] as? NSNumber)?.doubleValue,
              width > 0, height > 0, width * height <= 100_000_000 else { return nil }

        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 1600
        ]
        guard let thumbnail = CGImageSourceCreateThumbnailAtIndex(input, 0, options as CFDictionary) else { return nil }
        let bytes = NSMutableData()
        guard let output = CGImageDestinationCreateWithData(bytes as CFMutableData, UTType.jpeg.identifier as CFString, 1, nil) else { return nil }
        // Give ImageIO only pixels and compression settings, never the source metadata.
        CGImageDestinationAddImage(output, thumbnail, [kCGImageDestinationLossyCompressionQuality: 0.84] as CFDictionary)
        guard CGImageDestinationFinalize(output), bytes.length <= 2 * 1024 * 1024 else { return nil }
        return bytes.base64EncodedString()
    }
}
